import { LanguageCode } from './kiosk';

export type GenderOption = 'female' | 'male' | 'other' | 'prefer_not_to_say';

export type AgeInputMode = 'age' | 'dob';

export type PersistenceMode = 'frontend_local_storage' | 'fastapi_sqlite_api';

export interface PatientConsent {
  consentGiven: boolean;
  consentTimestamp: string;
  consentVersion: string;
  consentLanguage: LanguageCode;
  consentTextSnapshot: string;
}

export interface PatientRecord {
  id: string;
  patientCode: string;
  fullName: string;
  ageYears: number | null;
  dateOfBirth: string | null;
  gender: GenderOption;
  mobileNumber: string | null;
  villageLocation: string;
  preferredLanguage: LanguageCode;
  consent: PatientConsent;
  createdAt: string;
  updatedAt: string;
  storageSource: PersistenceMode;
  syncStatus: 'pending_backend' | 'synced';
}

export interface PatientRegistrationDraft {
  fullName: string;
  ageInputMode: AgeInputMode;
  ageYearsInput: string;
  dateOfBirthInput: string;
  gender: GenderOption | '';
  mobileNumberInput: string;
  villageLocation: string;
  preferredLanguage: LanguageCode;
}

export interface CreatePatientInput {
  fullName: string;
  ageYears: number | null;
  dateOfBirth: string | null;
  gender: GenderOption;
  mobileNumber: string | null;
  villageLocation: string;
  preferredLanguage: LanguageCode;
  consent: PatientConsent;
  submissionKey: string;
}

export type PatientSearchMatchKind = 'none' | 'single' | 'multiple';

export interface PatientSearchOutcome {
  kind: PatientSearchMatchKind;
  matches: PatientRecord[];
  normalizedQuery: string;
}
