import { vi } from 'vitest';

export interface MockBackendRecord {
  id: string;
  patient_code: string;
  full_name: string;
  age_years: number | null;
  date_of_birth: string | null;
  gender: 'female' | 'male' | 'other' | 'prefer_not_to_say';
  mobile_number: string | null;
  village_location: string;
  preferred_language: 'en' | 'kn' | 'hi';
  consent: {
    consent_given: boolean;
    consent_timestamp: string;
    consent_version: string;
    consent_language: 'en' | 'kn' | 'hi';
    consent_text_snapshot: string;
  };
  created_at: string;
  updated_at: string;
  storage_source: 'fastapi_sqlite_api';
  sync_status: 'pending_backend';
  submission_key?: string;
}

/**
 * Simulates the FastAPI HTTP JSON wire contract for jsdom unit/component tests
 * so ApiPatientRepository + apiClient are exercised end-to-end in Vitest.
 */
export function installFastApiFetchStub(initialRecords: MockBackendRecord[] = []) {
  const db: MockBackendRecord[] = [...initialRecords];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl = typeof input === 'string' ? input : input.toString();
    const url = new URL(rawUrl, 'http://127.0.0.1:8000');
    const method = (init?.method ?? 'GET').toUpperCase();

    const jsonResponse = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

    if (url.pathname === '/api/health' && method === 'GET') {
      return jsonResponse({
        status: 'ok',
        app: 'AarogyaPod API',
        device_id: 'AAROGYAPOD_001',
        database: { status: 'connected', engine: 'sqlite' },
        timestamp: new Date().toISOString(),
      });
    }

    if (url.pathname === '/api/patients' && method === 'POST') {
      const payload = JSON.parse(String(init?.body ?? '{}'));
      if (!payload.consent?.consent_given) {
        return jsonResponse(
          {
            status: 'error',
            error: { code: 'VALIDATION_ERROR', message: 'Consent required.' },
          },
          422
        );
      }
      if (payload.submission_key) {
        const existing = db.find((p) => p.submission_key === payload.submission_key);
        if (existing) {
          return jsonResponse({ status: 'success', data: existing }, 201);
        }
      }

      const id = crypto.randomUUID();
      const compact = id.replace(/-/g, '').toUpperCase();
      const now = new Date().toISOString();
      const record: MockBackendRecord = {
        id,
        patient_code: `AP-${compact.slice(0, 4)}-${compact.slice(4, 8)}`,
        full_name: payload.full_name,
        age_years: payload.age_years ?? null,
        date_of_birth: payload.date_of_birth ?? null,
        gender: payload.gender,
        mobile_number: payload.mobile_number ?? null,
        village_location: payload.village_location,
        preferred_language: payload.preferred_language,
        consent: payload.consent,
        created_at: now,
        updated_at: now,
        storage_source: 'fastapi_sqlite_api',
        sync_status: 'pending_backend',
        submission_key: payload.submission_key,
      };
      db.unshift(record);
      return jsonResponse({ status: 'success', data: record }, 201);
    }

    if (url.pathname === '/api/patients/search' && method === 'GET') {
      const q = (url.searchParams.get('query') ?? '').trim();
      const lower = q.toLowerCase();
      const digits = q.replace(/\D/g, '').slice(-10);
      const matches = db.filter(
        (p) =>
          p.id.toLowerCase() === lower ||
          p.patient_code.toLowerCase() === lower ||
          (digits.length === 10 && p.mobile_number === digits)
      );
      const kind =
        matches.length === 0 ? 'none' : matches.length === 1 ? 'single' : 'multiple';
      return jsonResponse({
        status: 'success',
        data: { kind, matches, normalized_query: q },
      });
    }

    if (url.pathname.startsWith('/api/patients/by-code/') && method === 'GET') {
      const code = decodeURIComponent(
        url.pathname.replace('/api/patients/by-code/', '')
      ).toUpperCase();
      const found = db.find((p) => p.patient_code.toUpperCase() === code);
      if (!found) {
        return jsonResponse(
          { status: 'error', error: { code: 'NOT_FOUND', message: 'Not found' } },
          404
        );
      }
      return jsonResponse({ status: 'success', data: found });
    }

    if (url.pathname.startsWith('/api/patients/') && method === 'GET') {
      const id = decodeURIComponent(url.pathname.replace('/api/patients/', '')).toLowerCase();
      const found = db.find((p) => p.id.toLowerCase() === id);
      if (!found) {
        return jsonResponse(
          { status: 'error', error: { code: 'NOT_FOUND', message: 'Not found' } },
          404
        );
      }
      return jsonResponse({ status: 'success', data: found });
    }

    return jsonResponse(
      { status: 'error', error: { code: 'NOT_FOUND', message: 'Route not found' } },
      404
    );
  });

  vi.stubGlobal('fetch', fetchMock);
  return { db, fetchMock };
}
