import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { TRANSLATIONS } from '../i18n/translations';

function buildActivePatientResponse() {
  return {
    id: '550e8400-e29b-41d4-a716-446655440066',
    patient_code: 'AP-550E-0066',
    full_name: 'Ramesh Kulkarni',
    age_years: 61,
    date_of_birth: null,
    gender: 'male',
    mobile_number: null,
    village_location: 'Dharwad',
    preferred_language: 'en',
    consent: {
      consent_given: true,
      consent_timestamp: '2026-12-05T10:00:00Z',
      consent_version: 'AAROGYAPOD-CONSENT-V1.0',
      consent_language: 'en',
      consent_text_snapshot: 'Consented for preliminary screening.',
    },
    created_at: '2026-12-05T10:00:00Z',
    updated_at: '2026-12-05T10:00:00Z',
    storage_source: 'fastapi_sqlite_api',
    sync_status: 'pending_backend',
  };
}

describe('AarogyaPod Milestone 6: Symptom Assessment & Preliminary Screening UI', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem('aarogyapod.dev.classic_step_mode.v1', '1');
    window.sessionStorage.setItem(
      'aarogyapod.session.active_patient_id.v1',
      '550e8400-e29b-41d4-a716-446655440066'
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('completes full multi-step symptom workflow with validation, edit correction, loading state, emergency warning, and simulated-vital separation', async () => {
    const patient = buildActivePatientResponse();
    let resolveAssess!: (res: Response) => void;
    const submittedPayload: Record<string, unknown> = {};

    const fetchSpy = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith(`/api/patients/${patient.id}`) && method === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'success', data: patient }), { status: 200 })
        );
      }

      if (url.endsWith('/api/symptoms/assess') && method === 'POST') {
        Object.assign(submittedPayload, JSON.parse(String(init?.body ?? '{}')));
        return new Promise<Response>((resolve) => {
          resolveAssess = resolve;
        });
      }

      return Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchSpy);

    const user = userEvent.setup();
    render(<App />);

    // Open Symptoms screen (no login required)
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.symptoms }));
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.en.symptomAssessment.steps.introTitle })
    ).toBeInTheDocument();

    // Step 1 -> Step 2
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.steps.introStartCta })
    );

    // Validation prevents continuing with zero selected categories
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );
    expect(
      screen.getByText(TRANSLATIONS.en.symptomAssessment.validation.selectSymptomRequired)
    ).toBeInTheDocument();

    // Select multiple symptoms + free text
    await user.click(screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.categories.fever));
    await user.click(
      screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.categories.difficulty_breathing)
    );
    await user.type(
      screen.getByLabelText(new RegExp(TRANSLATIONS.en.symptomAssessment.steps.freeTextLabel, 'i')),
      'Feeling breathless while walking'
    );
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );

    // Step 3 Duration
    await user.click(screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.durations.today));
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );

    // Step 4 Severity
    await user.click(screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.severities.moderate));
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );

    // Step 5 Progression
    await user.click(
      screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.progressions.getting_worse)
    );
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );

    // Step 6 Follow-up warning checks -> Step 7 Review
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );
    expect(
      screen.getByRole('heading', { name: TRANSLATIONS.en.symptomAssessment.steps.reviewTitle })
    ).toBeInTheDocument();

    // Go back from Review to change Duration -> return forward cleanly
    await user.click(
      screen.getByRole('button', {
        name: `${TRANSLATIONS.en.symptomAssessment.editCta} ${TRANSLATIONS.en.symptomAssessment.resultSections.duration}`,
      })
    );
    await user.click(screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.durations['1_2_days']));
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );

    // Submit -> verify loading state first
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.submitCta })
    );
    expect(
      screen.getByText(TRANSLATIONS.en.symptomAssessment.submittingLabel)
    ).toBeInTheDocument();

    // Resolve API response with emergency attention + simulated vital warning + Gemini unavailable fallback
    resolveAssess(
      new Response(
        JSON.stringify({
          status: 'success',
          data: {
            assessment_id: 'aaaaaaaa-1111-2222-3333-444444444444',
            patient_id: patient.id,
            facility_id: 'fac-mandya-001',
            preferred_language: 'en',
            selected_categories: ['fever', 'difficulty_breathing'],
            free_text_provided: true,
            free_text_description: 'Feeling breathless while walking',
            duration_code: '1_2_days',
            severity: 'moderate',
            progression: 'getting_worse',
            additional_answers: { has_chest_discomfort: 'not_sure', lost_consciousness: 'not_sure' },
            risk_category: 'emergency_attention',
            risk_rule_ids: ['RULE_DEMO_EMERG_BREATHING'],
            triggered_rules: [
              {
                rule_id: 'RULE_DEMO_EMERG_BREATHING',
                source_reference: 'AarogyaPod Demo Rules',
                version: '0.1.0-demo',
                review_status: 'pending_clinician_review',
                review_date: null,
                clinician_approved: false,
                validation_status: 'NOT_CLINICALLY_VALIDATED',
                rationale: 'Reported difficulty breathing flagged under demonstration rule.',
              },
            ],
            rule_set_version: '0.1.0-demo',
            rule_validation_status: 'NOT_CLINICALLY_VALIDATED',
            is_demonstration_only: true,
            recommended_next_step: 'Seek immediate in-person attention.',
            assessment_summary: 'Software demonstration preliminary summary.',
            disclaimer: TRANSLATIONS.en.symptomAssessment.preliminaryDisclaimer,
            important_limitations: ['NOT_CLINICALLY_VALIDATED'],
            ai_assisted: false,
            ai_status: 'unavailable',
            ai_extracted: null,
            offline_completed: false,
            is_simulated_context: true,
            vital_context: {
              has_measurements: true,
              measured_at: '2026-12-05T10:15:00Z',
              source: 'simulated',
              is_simulated: true,
              used_for_clinical_risk: false,
              heart_rate_bpm: 78,
              spo2_percent: 98,
              temperature_celsius: 37.0,
              blood_pressure_status: 'not_available',
              notice: 'Demonstration data — not real patient measurements.',
            },
            review_status: 'pending_review',
            reviewed_by_staff_id: null,
            reviewed_at: null,
            review_note: null,
            created_at: '2026-12-05T10:20:00Z',
            updated_at: '2026-12-05T10:20:00Z',
          },
        }),
        { status: 201 }
      )
    );

    expect(submittedPayload.duration_code).toBe('1_2_days');
    expect(
      await screen.findByText(TRANSLATIONS.en.symptomAssessment.emergencyWarningTitle)
    ).toBeInTheDocument();
    expect(
      screen.getByText(TRANSLATIONS.en.symptomAssessment.resultSections.vitalsSimulatedWarning)
    ).toBeInTheDocument();
    expect(
      screen.getByText(TRANSLATIONS.en.symptomAssessment.aiStatuses.unavailable)
    ).toBeInTheDocument();
    expect(
      screen.getByText(TRANSLATIONS.en.symptomAssessment.preliminaryDisclaimer)
    ).toBeInTheDocument();
  }, 15000);

  it('supports offline screening, Kannada & Hindi translations, unavailable vitals message, and staff review', async () => {
    const patient = buildActivePatientResponse();
    const assessBody: Record<string, unknown> = {};
    let currentAssessment: {
      assessment_id: string;
      patient_id: string;
      facility_id: string | null;
      preferred_language: string;
      selected_categories: string[];
      free_text_provided: boolean;
      free_text_description: string | null;
      duration_code: string;
      severity: string;
      progression: string;
      additional_answers: Record<string, string>;
      risk_category: string;
      risk_rule_ids: string[];
      triggered_rules: Array<Record<string, unknown>>;
      rule_set_version: string;
      rule_validation_status: string;
      is_demonstration_only: boolean;
      recommended_next_step: string;
      assessment_summary: string;
      disclaimer: string;
      important_limitations: string[];
      ai_assisted: boolean;
      ai_status: string;
      ai_extracted: null;
      offline_completed: boolean;
      is_simulated_context: boolean;
      vital_context: Record<string, unknown>;
      review_status: string;
      reviewed_by_staff_id: string | null;
      reviewed_at: string | null;
      review_note: string | null;
      created_at: string;
      updated_at: string;
    } = {
      assessment_id: 'bbbbbbbb-1111-2222-3333-444444444444',
      patient_id: patient.id,
      facility_id: 'fac-mandya-001',
      preferred_language: 'en',
      selected_categories: ['headache'],
      free_text_provided: false,
      free_text_description: null,
      duration_code: 'today',
      severity: 'mild',
      progression: 'staying_same',
      additional_answers: {},
      risk_category: 'routine_medical_review',
      risk_rule_ids: ['RULE_DEMO_ROUTINE_BASELINE'],
      triggered_rules: [
        {
          rule_id: 'RULE_DEMO_ROUTINE_BASELINE',
          source_reference: 'AarogyaPod Demo Rules',
          version: '0.1.0-demo',
          review_status: 'pending_clinician_review',
          review_date: null,
          clinician_approved: false,
          validation_status: 'NOT_CLINICALLY_VALIDATED',
          rationale: 'Routine demonstration rule.',
        },
      ],
      rule_set_version: '0.1.0-demo',
      rule_validation_status: 'NOT_CLINICALLY_VALIDATED',
      is_demonstration_only: true,
      recommended_next_step: 'Schedule routine review.',
      assessment_summary: 'Routine demonstration summary.',
      disclaimer: TRANSLATIONS.en.symptomAssessment.preliminaryDisclaimer,
      important_limitations: ['NOT_CLINICALLY_VALIDATED'],
      ai_assisted: false,
      ai_status: 'offline_skipped',
      ai_extracted: null,
      offline_completed: true,
      is_simulated_context: false,
      vital_context: {
        has_measurements: false,
        measured_at: null,
        source: null,
        is_simulated: false,
        used_for_clinical_risk: false,
        heart_rate_bpm: null,
        spo2_percent: null,
        temperature_celsius: null,
        blood_pressure_status: 'not_available',
        notice: 'Vital measurements are not available.',
      },
      review_status: 'pending_review',
      reviewed_by_staff_id: null,
      reviewed_at: null,
      review_note: null,
      created_at: '2026-12-05T10:30:00Z',
      updated_at: '2026-12-05T10:30:00Z',
    };

    const staffProfile = {
      auth_user_id: '22222222-2222-2222-2222-222222222222',
      profile_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      full_name: 'Kiran Health Worker',
      role: 'healthcare_worker',
      facility_id: 'fac-mandya-001',
      is_active: true,
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = (init?.method ?? 'GET').toUpperCase();

        if (url.endsWith(`/api/patients/${patient.id}`)) {
          return new Response(JSON.stringify({ status: 'success', data: patient }), { status: 200 });
        }
        if (url.endsWith('/api/symptoms/assess') && method === 'POST') {
          Object.assign(assessBody, JSON.parse(String(init?.body ?? '{}')));
          return new Response(JSON.stringify({ status: 'success', data: currentAssessment }), {
            status: 201,
          });
        }
        if (url.endsWith('/api/sync/status')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                backend_status: 'ok',
                local_db_status: 'connected',
                cloud_configured: true,
                cloud_status: 'connected',
                pending_count: 1,
                syncing_count: 0,
                synced_count: 0,
                failed_count: 0,
                last_successful_sync_at: null,
              },
            }),
            { status: 200 }
          );
        }
        if (url.endsWith('/api/auth/login') && method === 'POST') {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: { access_token: 'mock-staff-jwt', staff: staffProfile },
            }),
            { status: 200 }
          );
        }
        if (url.endsWith('/api/admin/overview')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                total_patients: 1,
                pending_sync_count: 1,
                failed_sync_count: 0,
                synced_count: 0,
                recent_audit_logs: [],
                sync_status: {
                  backend_status: 'ok',
                  local_db_status: 'connected',
                  cloud_configured: true,
                  cloud_status: 'connected',
                  pending_count: 1,
                  syncing_count: 0,
                  synced_count: 0,
                  failed_count: 0,
                  last_successful_sync_at: null,
                },
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/symptoms/facility/assessments') && method === 'GET') {
          return new Response(
            JSON.stringify({ status: 'success', data: [currentAssessment] }),
            { status: 200 }
          );
        }
        if (url.includes('/api/symptoms/assessment/') && url.endsWith('/review')) {
          const body = JSON.parse(String(init?.body ?? '{}'));
          currentAssessment = {
            ...currentAssessment,
            review_status: body.review_status,
            review_note: body.review_note,
            reviewed_by_staff_id: staffProfile.profile_id,
            reviewed_at: '2026-12-05T10:40:00Z',
          };
          return new Response(JSON.stringify({ status: 'success', data: currentAssessment }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
      })
    );

    const user = userEvent.setup();
    render(<App />);

    // Toggle offline mode and verify Offline banner + offline_mode submission
    await user.click(screen.getByRole('button', { name: /Online/i }));
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.symptoms }));
    expect(
      await screen.findByText(TRANSLATIONS.en.symptomAssessment.offlineBannerTitle)
    ).toBeInTheDocument();

    // Check Kannada & Hindi translations cleanly on intro screen
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.language }));
    await user.click(screen.getByRole('button', { name: /ಕನ್ನಡ/i }));
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.kn.nav.symptoms }));
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.kn.symptomAssessment.steps.introTitle })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: TRANSLATIONS.kn.nav.language }));
    await user.click(screen.getByRole('button', { name: /हिन्दी/i }));
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.hi.nav.symptoms }));
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.hi.symptomAssessment.steps.introTitle })
    ).toBeInTheDocument();

    // Switch back to English and submit offline assessment with no vitals
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.hi.nav.language }));
    await user.click(screen.getByRole('button', { name: /English/i }));
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.symptoms }));

    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.steps.introStartCta })
    );
    await user.click(screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.categories.headache));
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );
    await user.click(screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.durations.today));
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );
    await user.click(screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.severities.mild));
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

    expect(assessBody.offline_mode).toBe(true);
    expect(
      await screen.findByText(TRANSLATIONS.en.symptomAssessment.aiStatuses.offline_skipped)
    ).toBeInTheDocument();
    expect(
      screen.getByText(TRANSLATIONS.en.symptomAssessment.resultSections.vitalsUnavailable)
    ).toBeInTheDocument();

    // Open Admin Status -> sign in as Staff -> save assessment review note
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.admin }));
    await user.type(screen.getByLabelText(/Staff Email/i), 'worker.f1@aarogyapod.test');
    await user.type(screen.getByLabelText(/^Password$/i), 'WorkerPass!2026');
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.adminDashboard.signInCta }));

    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.en.symptomAssessment.staffReview.sectionTitle })
    ).toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.staffReview.statusLabel),
      'referred'
    );
    await user.type(
      screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.staffReview.noteLabel),
      'Scheduled doctor consult'
    );
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.staffReview.saveReviewCta })
    );

    expect(
      await screen.findByText(TRANSLATIONS.en.symptomAssessment.staffReview.savedNotice)
    ).toBeInTheDocument();
  }, 15000);
});
