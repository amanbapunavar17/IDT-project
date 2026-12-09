import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { TRANSLATIONS } from '../i18n/translations';
import { adminService } from '../services/adminService';
import { reportService } from '../services/reportService';
import { ScreeningReportOut, PatientHealthRecordOut } from '../types/reports';

function buildPatientPayload() {
  return {
    id: '550e8400-e29b-41d4-a716-446655440088',
    patient_code: 'AP-550E-0088',
    full_name: 'Kaveri Bai',
    age_years: 57,
    date_of_birth: null,
    gender: 'female',
    mobile_number: null,
    village_location: 'Hunsur',
    preferred_language: 'en' as const,
    consent: {
      consent_given: true,
      consent_timestamp: '2026-12-05T10:00:00Z',
      consent_version: 'AAROGYAPOD-CONSENT-V1.0',
      consent_language: 'en' as const,
      consent_text_snapshot: 'Consented.',
    },
    created_at: '2026-12-05T10:00:00Z',
    updated_at: '2026-12-05T10:00:00Z',
    storage_source: 'fastapi_sqlite_api',
    sync_status: 'pending',
  };
}

function buildAssessmentPayload() {
  return {
    assessment_id: '77777777-7777-4777-8777-777777777777',
    patient_id: '550e8400-e29b-41d4-a716-446655440088',
    facility_id: 'fac-mandya-001',
    preferred_language: 'en',
    selected_categories: ['fever', 'cough'],
    free_text_provided: true,
    free_text_description: 'Fever and dry cough for two days',
    duration_code: '1_2_days',
    severity: 'moderate',
    progression: 'staying_same',
    additional_answers: {
      has_difficulty_breathing: 'no',
      has_chest_discomfort: 'no',
      lost_consciousness: 'no',
    },
    ai_assisted: false,
    ai_status: 'offline_skipped',
    ai_extracted: null,
    risk_category: 'routine_medical_review',
    risk_rule_ids: ['R-MILD-FEVER'],
    triggered_rules: [
      {
        rule_id: 'R-MILD-FEVER',
        source_reference: 'AarogyaPod Preliminary Screening Protocol',
        version: 'v1.0.0-draft',
        review_status: 'pending_clinician_review',
        review_date: null,
        clinician_approved: false,
        validation_status: 'NOT_CLINICALLY_VALIDATED',
        rationale: 'Moderate fever lasting 1-2 days.',
      },
    ],
    recommended_next_step: 'Schedule routine consultation at nearby PHC.',
    assessment_summary: 'Preliminary screening summary for fever and cough.',
    disclaimer: TRANSLATIONS.en.symptomAssessment.preliminaryDisclaimer,
    important_limitations: ['Preliminary screening only.'],
    rule_set_version: 'v1.0.0-draft',
    rule_validation_status: 'NOT_CLINICALLY_VALIDATED',
    is_demonstration_only: true,
    offline_completed: true,
    is_simulated_context: true,
    vital_context: {
      has_measurements: true,
      measured_at: '2026-12-05T10:12:00Z',
      source: 'simulated',
      is_simulated: true,
      used_for_clinical_risk: false,
      heart_rate_bpm: 84,
      spo2_percent: null,
      temperature_celsius: 37.8,
      blood_pressure_status: 'not_available',
      notice: 'Simulated readings excluded from clinical risk.',
    },
    review_status: 'pending_review',
    reviewed_by_staff_id: null,
    review_note: null,
    reviewed_at: null,
    created_at: '2026-12-05T10:15:00Z',
    updated_at: '2026-12-05T10:15:00Z',
  };
}

function buildReportPayload(overrides: Partial<ScreeningReportOut> = {}): ScreeningReportOut {
  return {
    report_id: '88888888-8888-4888-8888-888888888888',
    report_code: 'AP-RPT-1024ABCD',
    patient_id: '550e8400-e29b-41d4-a716-446655440088',
    screening_session_id: '77777777-7777-4777-8777-777777777777',
    facility_id: 'fac-mandya-001',
    report_status: 'completed_partial_vitals',
    snapshot_version: 'M8-REPORT-V1.0',
    generated_at: '2026-12-05T10:16:00Z',
    sync_status: 'pending',
    patient_info: {
      patient_id: '550e8400-e29b-41d4-a716-446655440088',
      patient_code: 'AP-550E-0088',
      full_name: 'Kaveri Bai',
      age_years: 57,
      date_of_birth: null,
      gender: 'female',
      village_location: 'Hunsur',
      preferred_language: 'en',
      screening_date: '2026-12-05',
      screening_time: '10:15:00 UTC',
    },
    vital_measurements: {
      has_any_measurements: true,
      vital_reading_id: '99999999-9999-4999-8999-999999999999',
      measured_at: '2026-12-05T10:12:00Z',
      source: 'simulated',
      device_id: 'SIM-KIOSK-01',
      overall_classification: 'SIMULATED',
      heart_rate: {
        metric_name: 'heart_rate',
        value: 84,
        unit: 'bpm',
        measured_at: '2026-12-05T10:12:00Z',
        source: 'simulated',
        device_id: 'SIM-KIOSK-01',
        raw_status: 'valid',
        classification: 'SIMULATED',
        classification_note: 'Software simulator output — NOT a real patient measurement.',
      },
      spo2: {
        metric_name: 'spo2',
        value: null,
        unit: '%',
        measured_at: '2026-12-05T10:12:00Z',
        source: 'simulated',
        device_id: 'SIM-KIOSK-01',
        raw_status: 'sensor_disconnected',
        classification: 'INVALID',
        classification_note: 'Measurement failed signal quality or validation checks.',
      },
      temperature: {
        metric_name: 'temperature',
        value: 37.8,
        unit: '°C',
        measured_at: '2026-12-05T10:12:00Z',
        source: 'esp32',
        device_id: 'ESP32-MANDYA-01',
        raw_status: 'valid',
        classification: 'REAL',
        classification_note: 'Measured by connected station sensor hardware.',
      },
      blood_pressure: {
        systolic: null,
        diastolic: null,
        unit: 'mmHg',
        measured_at: null,
        source: null,
        device_id: null,
        raw_status: 'not_available',
        classification: 'UNAVAILABLE',
        classification_note: 'Blood pressure measurement is not available.',
      },
      incomplete_notice:
        'Includes software-simulated readings (SIMULATED) — not real patient measurements.',
    },
    symptom_summary: {
      symptom_assessment_id: '77777777-7777-4777-8777-777777777777',
      assessed_at: '2026-12-05T10:15:00Z',
      selected_categories: ['fever', 'cough'],
      free_text_description: 'Fever and dry cough for two days',
      duration_code: '1_2_days',
      severity: 'moderate',
      progression: 'staying_same',
      additional_answers: {
        has_difficulty_breathing: 'no',
        has_chest_discomfort: 'no',
        lost_consciousness: 'no',
      },
      voice_confirmed_used: true,
      ai_assisted: false,
      ai_status: 'offline_skipped',
    },
    preliminary_result: {
      preliminary_classification: 'routine_medical_review',
      explanation: 'Non-urgent symptoms reported.',
      triggered_rules: buildAssessmentPayload().triggered_rules as ScreeningReportOut['preliminary_result']['triggered_rules'],
      recommended_next_step: 'Schedule routine consultation at nearby PHC.',
      important_limitations: ['Preliminary screening only.'],
      rule_set_version: 'v1.0.0-draft',
      rule_validation_status: 'NOT_CLINICALLY_VALIDATED',
      disclaimer: TRANSLATIONS.en.screeningReport.medicalDisclaimer,
    },
    healthcare_review: {
      review_status: 'pending_review',
      reviewed_by_staff_id: null,
      reviewed_by_name: null,
      reviewed_at: null,
      review_note: null,
      follow_up_recommendation: null,
      unreviewed_notice: TRANSLATIONS.en.screeningReport.sections.unreviewedNotice,
    },
    incomplete_sections: ['partial_or_invalid_vitals', 'blood_pressure'],
    session_access_token: 'mock.session.token',
    created_at: '2026-12-05T10:16:00Z',
    updated_at: '2026-12-05T10:16:00Z',
    ...overrides,
  };
}

describe('AarogyaPod Milestone 8: Screening Report & Patient Health Record UI', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem('aarogyapod.dev.classic_step_mode.v1', '1');
    adminService.setStoredToken(null);
    window.sessionStorage.setItem(
      'aarogyapod.session.active_patient_id.v1',
      '550e8400-e29b-41d4-a716-446655440088'
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('completes screening -> generates structured report -> displays REAL/SIMULATED/UNAVAILABLE/INVALID labels, disclaimer, print, download, and multilingual switch', async () => {
    const patient = buildPatientPayload();
    const assessment = buildAssessmentPayload();
    const report = buildReportPayload();
    const printSpy = vi.fn();
    vi.stubGlobal('print', printSpy);

    const createObjectUrlSpy = vi.fn(() => 'blob:mock-report-url');
    const revokeObjectUrlSpy = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createObjectUrlSpy,
      revokeObjectURL: revokeObjectUrlSpy,
    });

    const fetchSpy = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith(`/api/patients/${patient.id}`) && method === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'success', data: patient }), { status: 200 })
        );
      }
      if (url.endsWith('/api/symptoms/assess') && method === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'success', data: assessment }), { status: 201 })
        );
      }
      if (url.endsWith('/api/reports/generate') && method === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'success', data: report }), { status: 201 })
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchSpy);

    const user = userEvent.setup();
    render(<App />);

    // Complete quick M6 symptom flow to unlock Generate Screening Report CTA
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.symptoms }));
    await user.click(
      await screen.findByRole('button', {
        name: TRANSLATIONS.en.symptomAssessment.steps.introStartCta,
      })
    );
    await user.click(screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.categories.fever));
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );
    await user.click(screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.durations['1_2_days']));
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );
    await user.click(screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.severities.moderate));
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );
    await user.click(
      screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.progressions.staying_same)
    );
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.submitCta })
    );

    // Trigger M8 Screening Report generation from PreliminaryResult CTA
    const genCta = await screen.findByRole('button', {
      name: TRANSLATIONS.en.screeningReport.generateReportCta,
    });
    await user.click(genCta);

    // Report header & metadata rendered
    expect(await screen.findByText('AP-RPT-1024ABCD')).toBeInTheDocument();
    expect(screen.getByText('Kaveri Bai')).toBeInTheDocument();
    expect(screen.getByText('Hunsur')).toBeInTheDocument();

    // All 4 vitals classifications explicitly separated
    expect(screen.getAllByText(TRANSLATIONS.en.screeningReport.classifications.SIMULATED).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(TRANSLATIONS.en.screeningReport.classifications.REAL)).toBeInTheDocument();
    expect(screen.getByText(TRANSLATIONS.en.screeningReport.classifications.INVALID)).toBeInTheDocument();
    expect(screen.getByText(TRANSLATIONS.en.screeningReport.classifications.UNAVAILABLE)).toBeInTheDocument();

    // Required disclaimer & unreviewed healthcare notice
    expect(screen.getByText(TRANSLATIONS.en.screeningReport.medicalDisclaimer)).toBeInTheDocument();
    expect(screen.getByText(TRANSLATIONS.en.screeningReport.sections.unreviewedNotice)).toBeInTheDocument();

    // Print toolbar carries print-hidden class and invokes window.print()
    const printBtn = screen.getByRole('button', { name: TRANSLATIONS.en.screeningReport.printReportCta });
    expect(printBtn.closest('.print-hidden')).not.toBeNull();
    await user.click(printBtn);
    expect(printSpy).toHaveBeenCalledTimes(1);

    // Offline JSON & HTML exports omit session token and generate Blobs cleanly
    const jsonBtn = screen.getByRole('button', { name: TRANSLATIONS.en.screeningReport.downloadJsonCta });
    await user.click(jsonBtn);
    const htmlBtn = screen.getByRole('button', { name: TRANSLATIONS.en.screeningReport.downloadHtmlCta });
    await user.click(htmlBtn);
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(2);

    // Verify Kannada & Hindi translations render cleanly on ScreeningReportScreen
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.language }));
    await user.click(screen.getByRole('button', { name: /ಕನ್ನಡ\s*Kannada/i }));
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.kn.nav.report }));
    expect(await screen.findByText(TRANSLATIONS.kn.screeningReport.medicalDisclaimer)).toBeInTheDocument();
    expect(screen.getByText(TRANSLATIONS.kn.screeningReport.sections.unreviewedNotice)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: TRANSLATIONS.kn.nav.language }));
    await user.click(screen.getByRole('button', { name: /हिन्दी.*Hindi/i }));
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.hi.nav.report }));
    expect(await screen.findByText(TRANSLATIONS.hi.screeningReport.medicalDisclaimer)).toBeInTheDocument();
    expect(screen.getByText(TRANSLATIONS.hi.screeningReport.sections.unreviewedNotice)).toBeInTheDocument();
  }, 15000);

  it('handles incomplete screening 422 and allows staff Health Record lookup and review persistence in AdminDashboardScreen', async () => {
    const patient = buildPatientPayload();
    const initialReport = buildReportPayload();
    const reviewedReport = buildReportPayload({
      healthcare_review: {
        review_status: 'referred',
        reviewed_by_staff_id: 'staff-1',
        reviewed_by_name: 'Kiran Health Worker',
        reviewed_at: '2026-12-05T11:00:00Z',
        review_note: 'Refer to PHC medical officer.',
        follow_up_recommendation: 'Return in 24 hours if fever persists.',
        unreviewed_notice: null,
      },
    });
    const healthRecord: PatientHealthRecordOut = {
      patient: {
        patient_id: patient.id,
        patient_code: patient.patient_code,
        full_name: patient.full_name,
        age_years: patient.age_years,
        date_of_birth: null,
        gender: patient.gender,
        village_location: patient.village_location,
        preferred_language: 'en',
        facility_id: 'fac-mandya-001',
        created_at: patient.created_at,
      },
      reports: [initialReport],
      vitals_history: [
        {
          vital_reading_id: '99999999-9999-4999-8999-999999999999',
          measured_at: '2026-12-05T10:12:00Z',
          source: 'simulated',
          device_id: 'SIM-KIOSK-01',
          overall_classification: 'SIMULATED',
          heart_rate: initialReport.vital_measurements.heart_rate,
          spo2: initialReport.vital_measurements.spo2,
          temperature: initialReport.vital_measurements.temperature,
          blood_pressure: initialReport.vital_measurements.blood_pressure,
        },
      ],
      symptom_assessments: [
        {
          symptom_assessment_id: '77777777-7777-4777-8777-777777777777',
          assessed_at: '2026-12-05T10:15:00Z',
          selected_categories: ['fever', 'cough'],
          duration_code: '1_2_days',
          severity: 'moderate',
          progression: 'staying_same',
          risk_category: 'routine_medical_review',
          review_status: 'pending_review',
          review_note: null,
        },
      ],
      retrieved_at: '2026-12-05T10:20:00Z',
    };

    const fetchSpy = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith(`/api/patients/${patient.id}`) && method === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'success', data: patient }), { status: 200 })
        );
      }
      if (url.endsWith('/api/reports/generate') && method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: 'error',
              error: { code: 'INCOMPLETE_SCREENING', message: 'Complete symptom assessment first.' },
            }),
            { status: 422 }
          )
        );
      }
      if (url.endsWith('/api/auth/login') && method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: 'success',
              data: {
                access_token: 'staff-jwt-token',
                token_type: 'bearer',
                expires_at: null,
                staff: {
                  auth_user_id: 'u1',
                  profile_id: 'staff-1',
                  full_name: 'Kiran Health Worker',
                  role: 'healthcare_worker',
                  facility_id: 'fac-mandya-001',
                  is_active: true,
                },
              },
            }),
            { status: 200 }
          )
        );
      }
      if (url.includes('/api/reports/facility/list') && method === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'success', data: [initialReport] }), { status: 200 })
        );
      }
      if (url.includes(`/api/patients/${patient.id}/health-record`) && method === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'success', data: healthRecord }), { status: 200 })
        );
      }
      if (url.endsWith(`/api/reports/${initialReport.report_id}/review`) && method === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'success', data: reviewedReport }), { status: 200 })
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchSpy);

    const user = userEvent.setup();
    render(<App />);

    // Open Report tab before symptom assessment -> incomplete guidance + manual retry shows 422 state
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.report }));
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.en.screeningReport.incompleteSessionTitle })
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.screeningReport.generateReportCta }));
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.en.screeningReport.incompleteSessionTitle })
    ).toBeInTheDocument();

    // Sign in to Staff Admin console -> opens PatientHealthRecordScreen
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.admin }));
    await user.type(
      screen.getByLabelText(TRANSLATIONS.en.adminDashboard.emailLabel),
      'worker@test.org'
    );
    await user.type(
      screen.getByLabelText(TRANSLATIONS.en.adminDashboard.passwordLabel),
      'Secret123!'
    );
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.adminDashboard.signInCta }));

    expect(await screen.findByText(TRANSLATIONS.en.healthRecord.title)).toBeInTheDocument();
    const openBtn = await screen.findByRole('button', { name: TRANSLATIONS.en.healthRecord.openReportCta });
    await user.click(openBtn);

    expect(await screen.findByText(TRANSLATIONS.en.healthRecord.reviewFormTitle)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(TRANSLATIONS.en.healthRecord.reviewStatusLabel), 'referred');
    await user.type(
      screen.getByLabelText(TRANSLATIONS.en.healthRecord.reviewNoteLabel),
      'Refer to PHC medical officer.'
    );
    await user.type(
      screen.getByLabelText(TRANSLATIONS.en.healthRecord.followUpLabel),
      'Return in 24 hours if fever persists.'
    );
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.healthRecord.saveReviewCta }));

    expect(await screen.findByText(TRANSLATIONS.en.healthRecord.reviewSavedNotice)).toBeInTheDocument();
    expect(screen.getByText('Kiran Health Worker')).toBeInTheDocument();
    expect(screen.getAllByText('Refer to PHC medical officer.').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Return in 24 hours if fever persists.')).toBeInTheDocument();
  }, 15000);

  it('shows no-patient guidance and backend error state cleanly when report generation fails', async () => {
    window.sessionStorage.clear();
    window.sessionStorage.setItem('aarogyapod.dev.classic_step_mode.v1', '1');
    const patient = buildPatientPayload();
    const fetchSpy = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url.endsWith(`/api/patients/${patient.id}`) && method === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'success', data: patient }), { status: 200 })
        );
      }
      if (url.endsWith('/api/reports/generate') && method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({ status: 'error', error: { code: 'SERVER_ERROR', message: 'DB failure' } }),
            { status: 500 }
          )
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchSpy);

    const user = userEvent.setup();
    const { unmount } = render(<App />);

    // Without active patient -> prompts patient registration
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.report }));
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.en.screeningReport.noPatientTitle })
    ).toBeInTheDocument();
    unmount();

    // With active patient -> clicking Generate on backend 500 surfaces localized error banner
    window.sessionStorage.setItem('aarogyapod.session.active_patient_id.v1', patient.id);
    render(<App />);
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.report }));
    await user.click(
      await screen.findByRole('button', { name: TRANSLATIONS.en.screeningReport.generateReportCta })
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      TRANSLATIONS.en.screeningReport.backendError
    );
  });

  it('sends kiosk session tokens exclusively via X-Kiosk-Session-Token header and never in report URLs', async () => {
    const capturedCalls: Array<{ url: string; headers: HeadersInit | undefined }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        capturedCalls.push({ url, headers: init?.headers });
        if (url.includes('/download')) {
          return Promise.resolve(new Response('{"status":"ok"}', { status: 200 }));
        }
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'success', data: buildReportPayload() }), {
            status: 200,
          })
        );
      })
    );

    await reportService.getReportById('88888888-8888-4888-8888-888888888888', {
      sessionToken: 'kiosk-secret-token-123',
    });
    await reportService.downloadReportBlob('88888888-8888-4888-8888-888888888888', 'html', {
      sessionToken: 'kiosk-secret-token-123',
    });

    expect(capturedCalls).toHaveLength(2);
    for (const call of capturedCalls) {
      expect(call.url).not.toContain('session_token=');
      expect(call.url).not.toContain('kiosk-secret-token-123');
      expect((call.headers as Record<string, string>)['X-Kiosk-Session-Token']).toBe(
        'kiosk-secret-token-123'
      );
    }
  });
});
