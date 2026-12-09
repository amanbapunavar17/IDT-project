import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { TRANSLATIONS } from '../i18n/translations';
import { LocalPresenceDetector } from '../services/camera/presenceDetectionService';
import { interpretConversationInput } from '../services/conversation/conversationInterpreter';
import { computeRemainingFollowUpKeys } from '../services/conversation/conversationValidation';
import { createInitialIntakeDraft } from '../services/conversation/conversationTypes';
import { kioskAudioActivation } from '../services/voice/audioActivationService';
import { BrowserSpeechSynthesisProvider } from '../services/voice/speechSynthesisService';
import { detectVoiceCapabilities } from '../services/voice/voiceCapabilityService';
import { adminService } from '../services/adminService';

function stubBrowserMediaAndSpeech(voices: Array<{ lang: string; name: string; localService?: boolean }>) {
  const speakCalls: Array<{ text: string; lang: string; voiceName: string }> = [];
  const cancelSpy = vi.fn();

  class MockUtterance {
    text: string;
    lang = '';
    voice: SpeechSynthesisVoice | null = null;
    rate = 1;
    onstart: (() => void) | null = null;
    onend: (() => void) | null = null;
    onerror: ((ev: { error?: string }) => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }

  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
  vi.stubGlobal('speechSynthesis', {
    speaking: false,
    pending: false,
    getVoices: vi.fn(() => voices.map((v) => ({ ...v, localService: v.localService ?? false }))),
    speak: vi.fn((utt: MockUtterance) => {
      speakCalls.push({
        text: utt.text,
        lang: utt.lang,
        voiceName: utt.voice?.name ?? '',
      });
      utt.onstart?.();
      utt.onend?.();
    }),
    cancel: cancelSpy,
    resume: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });

  return { speakCalls, cancelSpy };
}

describe('AarogyaPod Milestone 9: Voice-First Kiosk, Robot Assistant & Camera Presence', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    adminService.setStoredToken(null);
    kioskAudioActivation.reset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('hides patient-facing menu/dev clutter, exposes discreet Staff Console, and separates patient UX cleanly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ status: 'ok' }), { status: 200 }))
    );

    const user = userEvent.setup();
    render(<App />);

    // Default M9 patient view shows animated robot + Start Voice Checkup without 10-tab navbar
    expect(screen.getByRole('img', { name: new RegExp(TRANSLATIONS.en.voiceKiosk.robotName) })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: TRANSLATIONS.en.voiceKiosk.startVoiceSessionCta })
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Kiosk workflow' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: TRANSLATIONS.en.nav.symptoms })).not.toBeInTheDocument();

    // Discreet footer control opens Staff Console
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.admin }));
    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.en.adminDashboard.title })
    ).toBeInTheDocument();
  });

  it('triggers single greeting per visitor without repeating and triggers departure prompt safely', () => {
    const detector = new LocalPresenceDetector({
      motionPixelThreshold: 20,
      activeMotionRatioThreshold: 0.1,
      consecutiveHitsRequired: 2,
      departureGraceMs: 5000,
    });

    const onGreeting = vi.fn();
    const onDeparture = vi.fn();
    const onPresence = vi.fn();

    const frameA = new Uint8Array(64 * 48).fill(10);
    const frameB = new Uint8Array(64 * 48).fill(80);
    const frameC = new Uint8Array(64 * 48).fill(150);

    // Frame 1 establishes baseline, Frames 2 & 3 trigger 1 greeting (not repeated!)
    detector.processGrayscaleFrame(frameA, 1000, {
      onPresenceChange: onPresence,
      onNewVisitorGreetingReady: onGreeting,
      onVisitorDepartedCandidate: onDeparture,
    });
    detector.processGrayscaleFrame(frameB, 1300, {
      onPresenceChange: onPresence,
      onNewVisitorGreetingReady: onGreeting,
      onVisitorDepartedCandidate: onDeparture,
    });
    detector.processGrayscaleFrame(frameC, 1600, {
      onPresenceChange: onPresence,
      onNewVisitorGreetingReady: onGreeting,
      onVisitorDepartedCandidate: onDeparture,
    });
    // Subsequent movement does NOT re-trigger greeting
    detector.processGrayscaleFrame(frameA, 2000, {
      onPresenceChange: onPresence,
      onNewVisitorGreetingReady: onGreeting,
      onVisitorDepartedCandidate: onDeparture,
    });

    expect(onGreeting).toHaveBeenCalledTimes(1);
    expect(detector.getPresenceState()).toBe('visitor_present');
    expect(onDeparture).not.toHaveBeenCalled();

    // Static frames past departureGraceMs trigger departure confirmation prompt
    detector.processGrayscaleFrame(frameA, 7500, {
      onPresenceChange: onPresence,
      onNewVisitorGreetingReady: onGreeting,
      onVisitorDepartedCandidate: onDeparture,
    });
    expect(onDeparture).toHaveBeenCalledTimes(1);
    expect(detector.getPresenceState()).toBe('visitor_departed_candidate');
  });

  it('supports Kannada, Hindi, and English voice extraction and enforces strict per-language TTS + autoplay detection', async () => {
    // Only English installed initially -> Kannada and Hindi must NOT fall back to English!
    stubBrowserMediaAndSpeech([{ lang: 'en-US', name: 'Microsoft Zira' }]);

    const knCaps = await detectVoiceCapabilities('kn', true);
    const hiCaps = await detectVoiceCapabilities('hi', true);
    const enCaps = await detectVoiceCapabilities('en', true);

    expect(knCaps.perLocaleTts['kn-IN'].ttsAvailable).toBe(false);
    expect(hiCaps.perLocaleTts['hi-IN'].ttsAvailable).toBe(false);
    expect(enCaps.perLocaleTts['en-IN'].ttsAvailable).toBe(true);

    // When all 3 voices exist, each locale speaks cleanly using its matched voice
    const { speakCalls } = stubBrowserMediaAndSpeech([
      { lang: 'kn-IN', name: 'Microsoft Sapna Online' },
      { lang: 'hi-IN', name: 'Microsoft Swara Online' },
      { lang: 'en-IN', name: 'Microsoft Neerja Online' },
    ]);
    const synth = new BrowserSpeechSynthesisProvider();
    synth.speak('ನಮಸ್ಕಾರ', 'kn-IN');
    synth.speak('नमस्ते', 'hi-IN');
    synth.speak('Hello', 'en-IN');

    expect(speakCalls).toEqual([
      { text: 'ನಮಸ್ಕಾರ', lang: 'kn-IN', voiceName: 'Microsoft Sapna Online' },
      { text: 'नमस्ते', lang: 'hi-IN', voiceName: 'Microsoft Swara Online' },
      { text: 'Hello', lang: 'en-IN', voiceName: 'Microsoft Neerja Online' },
    ]);

    // Multilingual natural symptom + Indic numeral extraction + dynamic follow-up skipping
    const knSymptoms = interpretConversationInput(
      'SYMPTOM_DISCOVERY',
      'ನನಗೆ ಎರಡು ದಿನಗಳಿಂದ ಜ್ವರ ಮತ್ತು ತಲೆನೋವು ಇದೆ',
      'kn'
    );
    expect(knSymptoms.extractedCategories).toEqual(['fever', 'headache']);
    expect(knSymptoms.extractedDuration).toBe('1_2_days');

    const hiSymptoms = interpretConversationInput(
      'SYMPTOM_DISCOVERY',
      'मुझे तीन दिन से गंभीर बुखार और खांसी है',
      'hi'
    );
    expect(hiSymptoms.extractedCategories).toEqual(['fever', 'cough']);
    expect(hiSymptoms.extractedDuration).toBe('3_7_days');
    expect(hiSymptoms.extractedSeverity).toBe('severe');

    const knAge = interpretConversationInput('REG_AGE', '೫೮ ವರ್ಷ', 'kn');
    expect(knAge.extractedAge).toBe(58);

    // Dynamic follow-ups skip already reported symptoms (vomiting / breathing_difficulty)
    const draft = {
      ...createInitialIntakeDraft(),
      selectedCategories: ['difficulty_breathing', 'vomiting'] as (
        | 'difficulty_breathing'
        | 'vomiting'
      )[],
    };
    const remaining = computeRemainingFollowUpKeys(draft);
    expect(remaining).not.toContain('has_difficulty_breathing');
    expect(remaining).not.toContain('repeated_vomiting');
    expect(remaining).toContain('has_chest_discomfort');
  });

  it('completes conversational Voice Kiosk intake -> consent -> report -> care guidance -> clean session reset', async () => {
    stubBrowserMediaAndSpeech([{ lang: 'en-IN', name: 'En Voice' }]);

    const createdPatient = {
      id: '550e8400-e29b-41d4-a716-446655440099',
      patient_code: 'AP-M9-0099',
      full_name: 'Sita Devi',
      age_years: 48,
      date_of_birth: null,
      gender: 'female',
      mobile_number: '',
      village_location: 'Kollegal',
      preferred_language: 'en',
      consent: {
        consent_given: true,
        consent_timestamp: '2026-12-07T10:00:00Z',
        consent_version: 'AAROGYAPOD-CONSENT-V1.0',
        consent_language: 'en',
        consent_text_snapshot: 'Consent',
      },
      created_at: '2026-12-07T10:00:00Z',
      updated_at: '2026-12-07T10:00:00Z',
      storage_source: 'fastapi_sqlite_api',
      sync_status: 'pending',
    };

    const assessOut = {
      assessment_id: 'aaaa9999-1111-2222-3333-444444444444',
      patient_id: createdPatient.id,
      facility_id: 'fac-mandya-001',
      preferred_language: 'en',
      selected_categories: ['fever'],
      free_text_provided: true,
      free_text_description: 'Fever since yesterday moderate getting worse',
      duration_code: '1_2_days',
      severity: 'moderate',
      progression: 'getting_worse',
      additional_answers: {},
      risk_category: 'routine_medical_review',
      risk_rule_ids: ['R-01'],
      triggered_rules: [],
      rule_set_version: '0.1.0-demo',
      rule_validation_status: 'NOT_CLINICALLY_VALIDATED',
      is_demonstration_only: true,
      recommended_next_step: 'Visit PHC within 24 hours.',
      assessment_summary: 'Fever reported.',
      disclaimer: TRANSLATIONS.en.symptomAssessment.preliminaryDisclaimer,
      important_limitations: ['Preliminary only.'],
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
        notice: 'Unavailable',
      },
      review_status: 'pending_review',
      reviewed_by_staff_id: null,
      reviewed_at: null,
      review_note: null,
      created_at: '2026-12-07T10:02:00Z',
      updated_at: '2026-12-07T10:02:00Z',
    };

    const reportOut = {
      report_id: 'bbbb9999-1111-2222-3333-444444444444',
      report_code: 'AP-RPT-M90099AA',
      patient_id: createdPatient.id,
      screening_session_id: assessOut.assessment_id,
      facility_id: 'fac-mandya-001',
      report_status: 'completed_partial_vitals',
      snapshot_version: 'v1.0',
      generated_at: '2026-12-07T10:03:00Z',
      sync_status: 'pending',
      patient_info: {
        patient_id: createdPatient.id,
        patient_code: createdPatient.patient_code,
        full_name: createdPatient.full_name,
        age_years: 48,
        date_of_birth: null,
        gender: 'female',
        village_location: 'Kollegal',
        preferred_language: 'en',
        screening_date: '2026-12-07',
        screening_time: '10:03:00 UTC',
      },
      vital_measurements: {
        has_any_measurements: false,
        vital_reading_id: null,
        measured_at: null,
        source: null,
        device_id: null,
        overall_classification: 'UNAVAILABLE',
        heart_rate: {
          metric_name: 'heart_rate',
          value: null,
          unit: 'bpm',
          measured_at: null,
          source: null,
          device_id: null,
          raw_status: 'unavailable',
          classification: 'UNAVAILABLE',
          classification_note: 'Not obtained',
        },
        spo2: {
          metric_name: 'spo2',
          value: null,
          unit: '%',
          measured_at: null,
          source: null,
          device_id: null,
          raw_status: 'unavailable',
          classification: 'UNAVAILABLE',
          classification_note: 'Not obtained',
        },
        temperature: {
          metric_name: 'temperature',
          value: null,
          unit: '°C',
          measured_at: null,
          source: null,
          device_id: null,
          raw_status: 'unavailable',
          classification: 'UNAVAILABLE',
          classification_note: 'Not obtained',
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
          classification_note: 'Not available',
        },
        incomplete_notice: 'Unavailable',
      },
      symptom_summary: {
        symptom_assessment_id: assessOut.assessment_id,
        assessed_at: '2026-12-07T10:02:00Z',
        selected_categories: ['fever'],
        free_text_description: 'Fever since yesterday moderate getting worse',
        duration_code: '1_2_days',
        severity: 'moderate',
        progression: 'getting_worse',
        additional_answers: {},
        voice_confirmed_used: true,
        ai_assisted: false,
        ai_status: 'offline_skipped',
      },
      preliminary_result: {
        preliminary_classification: 'routine_medical_review',
        explanation: 'Non-urgent symptoms reported.',
        triggered_rules: [],
        recommended_next_step: 'Visit PHC within 24 hours.',
        important_limitations: ['Preliminary only.'],
        rule_set_version: '0.1.0-demo',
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
      incomplete_sections: ['vital_measurements'],
      session_access_token: '1900000000.signed',
      created_at: '2026-12-07T10:03:00Z',
      updated_at: '2026-12-07T10:03:00Z',
    };

    const careGuidanceList = [
      {
        guidance_id: 'cg-1',
        patient_id: createdPatient.id,
        report_id: reportOut.report_id,
        facility_id: 'fac-mandya-001',
        clinician_staff_id: 'doc-1',
        clinician_name: 'Dr. Ravi Kumar',
        clinician_role: 'doctor',
        clinician_approved: true,
        approved_recommendation: 'Maintain hydration and monitor temperature.',
        medicine_name: 'Paracetamol 500mg',
        prescribed_dosage: '1 tab SOS',
        prescribed_duration: '2 days',
        allergy_review_completed: true,
        contraindication_review_completed: true,
        prescribed_at: '2026-12-07T10:05:00Z',
        review_status: 'approved',
        created_at: '2026-12-07T10:05:00Z',
        updated_at: '2026-12-07T10:05:00Z',
      },
    ];

    let postedReportPayload: Record<string, unknown> = {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = (init?.method ?? 'GET').toUpperCase();
        if (url.endsWith('/api/voice/status')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: { local_offline_stt_available: false, online_gemini_stt_available: false },
            }),
            { status: 200 }
          );
        }
        if (url.endsWith('/api/patients') && method === 'POST') {
          return new Response(JSON.stringify({ status: 'success', data: createdPatient }), {
            status: 201,
          });
        }
        if (url.endsWith('/api/symptoms/assess') && method === 'POST') {
          return new Response(JSON.stringify({ status: 'success', data: assessOut }), {
            status: 201,
          });
        }
        if (url.endsWith('/api/reports/generate') && method === 'POST') {
          postedReportPayload = JSON.parse(String(init?.body ?? '{}'));
          return new Response(JSON.stringify({ status: 'success', data: reportOut }), {
            status: 201,
          });
        }
        if (url.includes(`/api/care-guidance/report/${reportOut.report_id}`)) {
          return new Response(JSON.stringify({ status: 'success', data: careGuidanceList }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
      })
    );

    const user = userEvent.setup();
    render(<App />);

    // Start Voice Checkup -> pick English
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.voiceKiosk.startVoiceSessionCta })
    );
    await user.click(screen.getByRole('button', { name: /English.*English/i }));

    // Natural multi-attribute answer typed/spoken
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.voiceKiosk.typeInsteadCta }));
    await user.type(
      screen.getByPlaceholderText(TRANSLATIONS.en.voiceKiosk.typePlaceholder),
      'Fever since yesterday moderate getting worse'
    );
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.voiceKiosk.sendTypedCta }));

    // Answer the 5 dynamic safety check questions cleanly
    for (let i = 0; i < 5; i += 1) {
      await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.followUpAnswers.no }));
    }

    // Conversational Registration -> New Patient
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.voiceKiosk.newVisitCta }));

    // Name -> Age -> Gender -> Village -> Skip Mobile
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.voiceKiosk.typeInsteadCta }));
    await user.type(screen.getByPlaceholderText(TRANSLATIONS.en.voiceKiosk.typePlaceholder), 'Sita Devi');
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.voiceKiosk.sendTypedCta }));

    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.voiceKiosk.typeInsteadCta }));
    await user.type(screen.getByPlaceholderText(TRANSLATIONS.en.voiceKiosk.typePlaceholder), '48');
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.voiceKiosk.sendTypedCta }));

    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.registrationForm.genderOptions.female })
    );

    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.voiceKiosk.typeInsteadCta }));
    await user.type(screen.getByPlaceholderText(TRANSLATIONS.en.voiceKiosk.typePlaceholder), 'Kollegal');
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.voiceKiosk.sendTypedCta }));

    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.voiceKiosk.skipOptionalCta }));

    // Explicit mandatory consent required before proceeding!
    const saveConsentBtn = screen.getByRole('button', { name: TRANSLATIONS.en.voiceKiosk.consentConfirmCta });
    expect(saveConsentBtn).toBeDisabled();
    await user.click(screen.getByRole('checkbox'));
    expect(saveConsentBtn).toBeEnabled();
    await user.click(saveConsentBtn);

    // Vitals stage -> generate Screening Report & read Care Guidance
    await user.click(
      await screen.findByRole('button', { name: TRANSLATIONS.en.voiceKiosk.continueToAssessmentCta })
    );

    expect(await screen.findByText(TRANSLATIONS.en.screeningReport.medicalDisclaimer)).toBeInTheDocument();
    expect(screen.getByText('Paracetamol 500mg')).toBeInTheDocument();
    expect(screen.getByText(/Dr\. Ravi Kumar/)).toBeInTheDocument();
    expect(postedReportPayload.voice_confirmed_used).toBe(true);

    // End Session cleanly -> wipes active patient pointer & returns to IDLE
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.voiceKiosk.finishSessionCta }));
    expect(
      await screen.findByRole('button', { name: TRANSLATIONS.en.voiceKiosk.startVoiceSessionCta })
    ).toBeInTheDocument();
    expect(window.sessionStorage.getItem('aarogyapod.session.active_patient_id.v1')).toBeNull();
  }, 15000);

  it('displays StaffKioskSetupPanel strictly after Staff Sign-In in AdminDashboardScreen', async () => {
    stubBrowserMediaAndSpeech([{ lang: 'en-IN', name: 'En Voice' }]);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = (init?.method ?? 'GET').toUpperCase();
        if (url.endsWith('/api/sync/status')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                backend_status: 'ok',
                local_db_status: 'connected',
                cloud_configured: false,
                cloud_status: 'not_configured',
                pending_count: 0,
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
              data: {
                access_token: 'staff-jwt',
                token_type: 'bearer',
                expires_at: null,
                staff: {
                  auth_user_id: 'u1',
                  profile_id: 's1',
                  full_name: 'Kiran Worker',
                  role: 'healthcare_worker',
                  facility_id: 'fac-mandya-001',
                  is_active: true,
                },
              },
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
                pending_sync_count: 0,
                failed_sync_count: 0,
                synced_count: 1,
                recent_audit_logs: [],
                sync_status: {
                  backend_status: 'ok',
                  local_db_status: 'connected',
                  cloud_configured: false,
                  cloud_status: 'not_configured',
                  pending_count: 0,
                  syncing_count: 0,
                  synced_count: 1,
                  failed_count: 0,
                  last_successful_sync_at: null,
                },
              },
            }),
            { status: 200 }
          );
        }
        if (url.endsWith('/api/device/status')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                provider_type: 'simulated',
                connection_status: 'disconnected',
                device_id: 'SIM-01',
                sensors: {
                  max30102: 'available',
                  ds18b20: 'available',
                  blood_pressure: 'not_integrated',
                  emergency_button: 'available',
                },
                simulation_running: false,
                is_simulated: true,
                reading_interval_seconds: 2,
                last_reading_at: null,
                scenario_mode: 'normal',
                active_patient_id: null,
              },
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ status: 'success', data: [] }), { status: 200 });
      })
    );

    const user = userEvent.setup();
    render(<App />);

    // Staff setup panel must NOT be visible before Staff Sign-In
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.admin }));
    expect(screen.queryByText(TRANSLATIONS.en.staffSetup.title)).not.toBeInTheDocument();

    // Sign in -> StaffKioskSetupPanel unlocks cleanly
    await user.type(screen.getByLabelText(TRANSLATIONS.en.adminDashboard.emailLabel), 'worker@test.org');
    await user.type(screen.getByLabelText(TRANSLATIONS.en.adminDashboard.passwordLabel), 'WorkerPass!123');
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.adminDashboard.signInCta }));

    expect(await screen.findByText(TRANSLATIONS.en.staffSetup.title)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: TRANSLATIONS.en.staffSetup.activateAudioCta })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: TRANSLATIONS.en.staffSetup.enableCameraCta })).toBeInTheDocument();
    expect(screen.getByText(TRANSLATIONS.en.staffSetup.cameraPrivacyDisclosure)).toBeInTheDocument();
  });

  it('uses backend neural TTS fallback when browser lacks Kannada voice and flags AUTOPLAY_BLOCKED on play rejection', async () => {
    const { CoordinatedSpeechSynthesisProvider } = await import(
      '../services/voice/speechSynthesisService'
    );

    vi.stubGlobal('speechSynthesis', {
      getVoices: () => [{ lang: 'en-US', name: 'English Zira', localService: true }],
      speak: vi.fn(),
      cancel: vi.fn(),
      speaking: false,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/api/voice/status')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                local_offline_stt_available: false,
                local_offline_tts_available: false,
                online_stt_available: true,
                online_tts_available: true,
                online_gemini_stt_available: false,
                azure_speech_configured: true,
                google_cloud_speech_configured: false,
                active_stt_provider: 'azure_ai_speech',
                active_tts_provider: 'azure_ai_speech',
              },
            }),
            { status: 200 }
          );
        }
        if (url.endsWith('/api/voice/synthesize')) {
          return new Response(new Blob(['FAKE_MP3'], { type: 'audio/mpeg' }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      })
    );

    const knCaps = await detectVoiceCapabilities('kn', true);
    expect(knCaps.backendTtsAvailable).toBe(true);
    expect(knCaps.ttsVoiceAvailable).toBe(true);
    expect(knCaps.activeTtsProvider).toBe('azure_ai_speech');

    const createUrlSpy = vi.fn(() => 'blob:mock-audio-url');
    const revokeUrlSpy = vi.fn();
    vi.stubGlobal('URL', {
      createObjectURL: createUrlSpy,
      revokeObjectURL: revokeUrlSpy,
    });

    let rejectNextPlay = false;
    class MockAudio {
      src: string;
      onplay: (() => void) | null = null;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;

      constructor(src: string) {
        this.src = src;
      }

      async play() {
        if (rejectNextPlay) {
          const err = new Error('play() failed because user did not interact');
          err.name = 'NotAllowedError';
          throw err;
        }
        this.onplay?.();
        setTimeout(() => this.onended?.(), 5);
      }

      pause() {}
    }
    vi.stubGlobal('Audio', MockAudio);

    const provider = new CoordinatedSpeechSynthesisProvider();
    provider.setBackendTtsAvailable(true);
    expect(provider.hasVoiceForLocale('kn-IN').available).toBe(true);

    const events: string[] = [];
    await new Promise<void>((resolve) => {
      provider.speak('ನಮಸ್ಕಾರ, ಆರೋಗ್ಯಪಾಡ್‌ಗೆ ಸ್ವಾಗತ', 'kn-IN', {
        onStart: () => events.push('start'),
        onEnd: () => {
          events.push('end');
          resolve();
        },
        onError: (code) => {
          events.push(`err:${code}`);
          resolve();
        },
      });
    });
    expect(events).toEqual(['start', 'end']);
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:mock-audio-url');

    // Now simulate autoplay block on audio.play() -> AUTOPLAY_BLOCKED surfaced cleanly
    rejectNextPlay = true;
    const blockedCode = await new Promise<string>((resolve) => {
      provider.speak('ನಮಸ್ಕಾರ', 'kn-IN', {
        onError: (code) => resolve(code),
      });
    });
    expect(blockedCode).toBe('AUTOPLAY_BLOCKED');
  });
});
