import {
  CreatePatientInput,
  GenderOption,
  PatientRecord,
  PatientSearchOutcome,
  PersistenceMode,
} from '../types/patient';
import { LanguageCode } from '../types/kiosk';
import { ApiClientError, apiRequest } from './apiClient';

export const CONSENT_VERSION = 'AAROGYAPOD-CONSENT-V1.0';
export const ACTIVE_PERSISTENCE_MODE: PersistenceMode = 'fastapi_sqlite_api';

// Session pointer stores ONLY the active patient's UUID in sessionStorage so refreshes
// re-fetch the authoritative record from FastAPI/SQLite. No PII or consent is stored locally.
const ACTIVE_PATIENT_SESSION_KEY = 'aarogyapod.session.active_patient_id.v1';

export type PatientServiceErrorCode =
  | 'BACKEND_UNAVAILABLE'
  | 'VALIDATION_ERROR'
  | 'DUPLICATE_PATIENT_CODE'
  | 'INVALID_CONSENT'
  | 'SERVER_ERROR';

export class PatientServiceError extends Error {
  public readonly code: PatientServiceErrorCode;
  public readonly details?: Array<{ field: string; message: string }>;

  constructor(
    code: PatientServiceErrorCode,
    message: string,
    details?: Array<{ field: string; message: string }>
  ) {
    super(message);
    this.name = 'PatientServiceError';
    this.code = code;
    this.details = details;
  }
}

export interface PatientRepository {
  readonly mode: PersistenceMode;
  createPatient(input: CreatePatientInput): Promise<PatientRecord>;
  getPatientById(id: string): Promise<PatientRecord | null>;
  getPatientByCode(patientCode: string): Promise<PatientRecord | null>;
  searchPatients(rawQuery: string): Promise<PatientSearchOutcome>;
  getActivePatientId(): string | null;
  setActivePatientId(id: string | null): void;
}

interface BackendPatientPayload {
  id: string;
  patient_code: string;
  full_name: string;
  age_years: number | null;
  date_of_birth: string | null;
  gender: GenderOption;
  mobile_number: string | null;
  village_location: string;
  preferred_language: LanguageCode;
  consent: {
    consent_given: boolean;
    consent_timestamp: string;
    consent_version: string;
    consent_language: LanguageCode;
    consent_text_snapshot: string;
  };
  created_at: string;
  updated_at: string;
  storage_source: PersistenceMode;
  sync_status: 'pending_backend' | 'synced';
}

interface PatientEnvelopeResponse {
  status: 'success';
  data: BackendPatientPayload;
}

interface PatientSearchEnvelopeResponse {
  status: 'success';
  data: {
    kind: 'none' | 'single' | 'multiple';
    matches: BackendPatientPayload[];
    normalized_query: string;
  };
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  app: string;
  device_id: string;
  database: {
    status: string;
    engine: string;
  };
  timestamp: string;
}

function mapPatientPayload(dto: BackendPatientPayload): PatientRecord {
  return {
    id: dto.id,
    patientCode: dto.patient_code,
    fullName: dto.full_name,
    ageYears: dto.age_years,
    dateOfBirth: dto.date_of_birth,
    gender: dto.gender,
    mobileNumber: dto.mobile_number,
    villageLocation: dto.village_location,
    preferredLanguage: dto.preferred_language,
    consent: {
      consentGiven: dto.consent.consent_given,
      consentTimestamp: dto.consent.consent_timestamp,
      consentVersion: dto.consent.consent_version,
      consentLanguage: dto.consent.consent_language,
      consentTextSnapshot: dto.consent.consent_text_snapshot,
    },
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
    storageSource: dto.storage_source,
    syncStatus: dto.sync_status,
  };
}

function mapApiError(err: unknown): PatientServiceError {
  if (err instanceof PatientServiceError) return err;
  if (err instanceof ApiClientError) {
    if (err.code === 'BACKEND_UNAVAILABLE') {
      return new PatientServiceError('BACKEND_UNAVAILABLE', err.message, err.details);
    }
    if (err.code === 'CONFLICT') {
      return new PatientServiceError('DUPLICATE_PATIENT_CODE', err.message, err.details);
    }
    if (err.code === 'VALIDATION_ERROR') {
      return new PatientServiceError('VALIDATION_ERROR', err.message, err.details);
    }
    return new PatientServiceError('SERVER_ERROR', err.message, err.details);
  }
  return new PatientServiceError(
    'SERVER_ERROR',
    err instanceof Error ? err.message : 'Unexpected error communicating with backend.'
  );
}

export function normalizeMobileNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function calculateAgeFromDob(dobIso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dobIso)) return null;
  const [y, m, d] = dobIso.split('-').map(Number);
  const birth = new Date(y, m - 1, d);
  if (
    Number.isNaN(birth.getTime()) ||
    birth.getFullYear() !== y ||
    birth.getMonth() !== m - 1 ||
    birth.getDate() !== d
  ) {
    return null;
  }
  const today = new Date();
  if (birth > today) return null;

  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age -= 1;
  }
  if (age < 0 || age > 125) return null;
  return age;
}

export async function fetchBackendHealth(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('/api/health', { method: 'GET', timeoutMs: 4000 });
}

/**
 * Authoritative Milestone 3 repository backed by FastAPI REST endpoints and SQLite.
 */
class ApiPatientRepository implements PatientRepository {
  public readonly mode: PersistenceMode = 'fastapi_sqlite_api';

  public async createPatient(input: CreatePatientInput): Promise<PatientRecord> {
    if (!input.consent.consentGiven || !input.consent.consentTimestamp) {
      throw new PatientServiceError(
        'INVALID_CONSENT',
        'Explicit patient consent is required before registration.'
      );
    }

    try {
      const response = await apiRequest<PatientEnvelopeResponse>('/api/patients', {
        method: 'POST',
        body: JSON.stringify({
          full_name: input.fullName.trim(),
          age_years: input.ageYears,
          date_of_birth: input.dateOfBirth,
          gender: input.gender,
          mobile_number: input.mobileNumber ? normalizeMobileNumber(input.mobileNumber) : null,
          village_location: input.villageLocation.trim(),
          preferred_language: input.preferredLanguage,
          consent: {
            consent_given: input.consent.consentGiven,
            consent_timestamp: input.consent.consentTimestamp,
            consent_version: input.consent.consentVersion,
            consent_language: input.consent.consentLanguage,
            consent_text_snapshot: input.consent.consentTextSnapshot,
          },
          submission_key: input.submissionKey,
        }),
      });

      const saved = mapPatientPayload(response.data);
      this.setActivePatientId(saved.id);
      return saved;
    } catch (err) {
      throw mapApiError(err);
    }
  }

  public async getPatientById(id: string): Promise<PatientRecord | null> {
    try {
      const response = await apiRequest<PatientEnvelopeResponse>(
        `/api/patients/${encodeURIComponent(id.trim())}`,
        { method: 'GET' }
      );
      return mapPatientPayload(response.data);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'NOT_FOUND') {
        return null;
      }
      throw mapApiError(err);
    }
  }

  public async getPatientByCode(patientCode: string): Promise<PatientRecord | null> {
    try {
      const response = await apiRequest<PatientEnvelopeResponse>(
        `/api/patients/by-code/${encodeURIComponent(patientCode.trim().toUpperCase())}`,
        { method: 'GET' }
      );
      return mapPatientPayload(response.data);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'NOT_FOUND') {
        return null;
      }
      throw mapApiError(err);
    }
  }

  public async searchPatients(rawQuery: string): Promise<PatientSearchOutcome> {
    const cleaned = rawQuery.trim();
    try {
      const response = await apiRequest<PatientSearchEnvelopeResponse>(
        `/api/patients/search?query=${encodeURIComponent(cleaned)}`,
        { method: 'GET' }
      );
      return {
        kind: response.data.kind,
        matches: response.data.matches.map(mapPatientPayload),
        normalizedQuery: response.data.normalized_query,
      };
    } catch (err) {
      throw mapApiError(err);
    }
  }

  public getActivePatientId(): string | null {
    try {
      if (typeof window === 'undefined' || !window.sessionStorage) return null;
      return window.sessionStorage.getItem(ACTIVE_PATIENT_SESSION_KEY);
    } catch {
      return null;
    }
  }

  public setActivePatientId(id: string | null): void {
    try {
      if (typeof window === 'undefined' || !window.sessionStorage) return;
      if (id) {
        window.sessionStorage.setItem(ACTIVE_PATIENT_SESSION_KEY, id);
      } else {
        window.sessionStorage.removeItem(ACTIVE_PATIENT_SESSION_KEY);
      }
    } catch {
      // Ignore non-fatal session pointer errors
    }
  }
}

export const patientService: PatientRepository = new ApiPatientRepository();
