import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { TRANSLATIONS } from '../i18n/translations';
import { detectVoiceCapabilities } from '../services/voice/voiceCapabilityService';
import { interpretSpokenAnswerForStep } from '../services/voice/voiceService';

class MockSpeechRecognition {
  static instances: MockSpeechRecognition[] = [];

  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onend: (() => void) | null = null;

  constructor() {
    MockSpeechRecognition.instances.push(this);
  }

  start = vi.fn(() => {
    this.onstart?.();
  });

  stop = vi.fn(() => {
    this.onend?.();
  });

  abort = vi.fn(() => {
    this.onerror?.({ error: 'aborted' });
  });

  emitResult(transcript: string, confidence = 0.92) {
    this.onresult?.({
      results: [[{ transcript, confidence }]],
    });
  }

  emitError(error: string, message = '') {
    this.onerror?.({ error, message });
  }
}

class MockUtterance {
  text: string;
  lang = '';
  voice: SpeechSynthesisVoice | null = null;
  rate = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(text: string) {
    this.text = text;
  }
}

function buildActivePatientResponse() {
  return {
    id: '550e8400-e29b-41d4-a716-446655440077',
    patient_code: 'AP-550E-0077',
    full_name: 'Meenakshi Bai',
    age_years: 65,
    date_of_birth: null,
    gender: 'female',
    mobile_number: null,
    village_location: 'Hassan',
    preferred_language: 'en',
    consent: {
      consent_given: true,
      consent_timestamp: '2026-12-05T10:00:00Z',
      consent_version: 'AAROGYAPOD-CONSENT-V1.0',
      consent_language: 'en',
      consent_text_snapshot: 'Consented.',
    },
    created_at: '2026-12-05T10:00:00Z',
    updated_at: '2026-12-05T10:00:00Z',
    storage_source: 'fastapi_sqlite_api',
    sync_status: 'pending_backend',
  };
}

function stubSpeechApis(voices: Array<{ lang: string; name: string }>) {
  const spoken: MockUtterance[] = [];
  const cancelSpy = vi.fn();
  const speakSpy = vi.fn((utt: MockUtterance) => {
    spoken.push(utt);
    utt.onstart?.();
    queueMicrotask(() => utt.onend?.());
  });

  vi.stubGlobal('SpeechRecognition', MockSpeechRecognition);
  vi.stubGlobal('webkitSpeechRecognition', MockSpeechRecognition);
  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
  vi.stubGlobal('speechSynthesis', {
    getVoices: () => voices as unknown as SpeechSynthesisVoice[],
    speak: speakSpy,
    cancel: cancelSpy,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      enumerateDevices: vi.fn(async () => [{ kind: 'audioinput', deviceId: 'mic-1' }]),
    },
  });
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: {
      query: vi.fn(async () => ({ state: 'granted' })),
    },
  });

  return { spoken, speakSpy, cancelSpy };
}

describe('AarogyaPod Milestone 7: Multilingual Voice Assistant Integration', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem('aarogyapod.dev.classic_step_mode.v1', '1');
    MockSpeechRecognition.instances = [];
    window.sessionStorage.setItem(
      'aarogyapod.session.active_patient_id.v1',
      '550e8400-e29b-41d4-a716-446655440077'
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('detects capabilities accurately without silently substituting voices across languages or claiming offline STT', async () => {
    stubSpeechApis([{ lang: 'en-IN', name: 'Indian English Voice' }]);

    const enCaps = await detectVoiceCapabilities('en', true);
    expect(enCaps.sttSupported).toBe(true);
    expect(enCaps.ttsSupported).toBe(true);
    expect(enCaps.ttsVoiceAvailable).toBe(true);
    expect(enCaps.targetLocale).toBe('en-IN');
    expect(enCaps.sttUsableOnline).toBe(true);

    // Kannada voice missing even though English voice exists -> must NOT substitute!
    const knCaps = await detectVoiceCapabilities('kn', true);
    expect(knCaps.targetLocale).toBe('kn-IN');
    expect(knCaps.ttsVoiceAvailable).toBe(false);

    // Offline disables browser cloud STT assumption
    const offlineCaps = await detectVoiceCapabilities('en', false);
    expect(offlineCaps.sttUsableOnline).toBe(false);
  });

  it('never submits unconfirmed speech, reads back answer, allows Edit + Confirm into M6, and guards ambiguous matches', async () => {
    const patient = buildActivePatientResponse();
    const { spoken, speakSpy, cancelSpy } = stubSpeechApis([
      { lang: 'en-IN', name: 'English India' },
      { lang: 'kn-IN', name: 'Kannada India' },
      { lang: 'hi-IN', name: 'Hindi India' },
    ]);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.endsWith(`/api/patients/${patient.id}`)) {
          return new Response(JSON.stringify({ status: 'success', data: patient }), { status: 200 });
        }
        return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
      })
    );

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.symptoms }));
    await user.click(
      await screen.findByRole('button', { name: TRANSLATIONS.en.symptomAssessment.steps.introStartCta })
    );

    // Consent gate visible -> grant voice consent
    expect(screen.getByText(TRANSLATIONS.en.voiceAssistant.consentTitle)).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.voiceAssistant.consentAllowCta })
    );

    // Listen to spoken instruction in en-IN
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.voiceAssistant.listenInstructionCta })
    );
    expect(speakSpy).toHaveBeenCalled();
    expect(spoken[spoken.length - 1].lang).toBe('en-IN');

    // Start listening -> emit recognized speech -> TTS read-back fires -> checkboxes MUST stay unchecked until Confirm!
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.voiceAssistant.startListeningCta })
    );
    expect(cancelSpy).toHaveBeenCalled();
    const rec = MockSpeechRecognition.instances[MockSpeechRecognition.instances.length - 1];
    expect(rec.lang).toBe('en-IN');

    await act(async () => {
      rec.emitResult('I have fever and cough');
    });

    expect(screen.getByText(TRANSLATIONS.en.voiceAssistant.recognizedHeading)).toBeInTheDocument();
    expect(spoken[spoken.length - 1].text).toContain('You said:');
    expect(
      screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.categories.fever)
    ).not.toBeChecked();

    // Edit recognized text before confirming -> replace cough with headache
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.voiceAssistant.editTextCta })
    );
    const editBox = screen.getByLabelText(TRANSLATIONS.en.voiceAssistant.editTextLabel);
    await user.clear(editBox);
    await user.type(editBox, 'I have fever and headache');

    // Now press Confirm -> only confirmed edited answer populates M6 controls
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.voiceAssistant.confirmCta })
    );

    expect(
      screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.categories.fever)
    ).toBeChecked();
    expect(
      screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.categories.headache)
    ).toBeChecked();
    expect(
      screen.getByLabelText(TRANSLATIONS.en.symptomAssessment.categories.cough)
    ).not.toBeChecked();

    // Advance to Step 3 & verify ambiguous speech prevents auto-selection and disables Confirm
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.symptomAssessment.continueCta })
    );
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.voiceAssistant.startListeningCta })
    );
    const recDur = MockSpeechRecognition.instances[MockSpeechRecognition.instances.length - 1];
    await act(async () => {
      recDur.emitResult('maybe today or two weeks');
    });
    expect(screen.getByText(TRANSLATIONS.en.voiceAssistant.ambiguousWarning)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: TRANSLATIONS.en.voiceAssistant.confirmCta })
    ).toBeDisabled();

    // Verify deterministic parser across Kannada & Hindi as well
    expect(interpretSpokenAnswerForStep(3, 'ಇಂದು', 'kn').duration).toBe('today');
    expect(interpretSpokenAnswerForStep(4, 'गंभीर', 'hi').severity).toBe('severe');
  });

  it('handles consent refusal, mic denial, empty/network errors, unsupported browsers, and offline fallback without blocking screening', async () => {
    const patient = buildActivePatientResponse();
    stubSpeechApis([{ lang: 'en-IN', name: 'English India' }]);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.endsWith(`/api/patients/${patient.id}`)) {
          return new Response(JSON.stringify({ status: 'success', data: patient }), { status: 200 });
        }
        return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
      })
    );

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.symptoms }));
    await user.click(
      await screen.findByRole('button', { name: TRANSLATIONS.en.symptomAssessment.steps.introStartCta })
    );

    // 1. Refuse voice consent -> manual input stays unobstructed
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.voiceAssistant.consentDeclineCta })
    );
    expect(screen.getByText(TRANSLATIONS.en.voiceAssistant.consentDeclinedStatus)).toBeInTheDocument();
    expect(MockSpeechRecognition.instances).toHaveLength(0);

    // Allow consent to test runtime error handling
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.voiceAssistant.consentAllowCta })
    );

    // 2. Empty recognition result -> clear feedback
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.voiceAssistant.startListeningCta })
    );
    await act(async () => {
      MockSpeechRecognition.instances[MockSpeechRecognition.instances.length - 1].emitError('no-speech');
    });
    expect(screen.getByText(TRANSLATIONS.en.voiceAssistant.errors.EMPTY_RESULT)).toBeInTheDocument();

    // 3. Permission denied -> clear feedback & denied badge
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.voiceAssistant.startListeningCta })
    );
    await act(async () => {
      MockSpeechRecognition.instances[MockSpeechRecognition.instances.length - 1].emitError('not-allowed');
    });
    expect(
      screen.getByText(TRANSLATIONS.en.voiceAssistant.errors.PERMISSION_DENIED)
    ).toBeInTheDocument();

    // 4. Switch to Kannada + verify trilingual voice strings and missing kn-IN voice notice
    await user.click(screen.getByRole('button', { name: 'ಕನ್ನಡ' }));
    expect(
      await screen.findByText(TRANSLATIONS.kn.voiceAssistant.languageNoVoiceLabel)
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.kn.voiceAssistant.listenInstructionCta })
    );
    expect(
      screen.getByText(TRANSLATIONS.kn.voiceAssistant.errors.TTS_VOICE_UNAVAILABLE)
    ).toBeInTheDocument();

    // 5. Switch to Hindi and toggle Offline Mode -> offline STT notice displays cleanly, manual tapping still works
    await user.click(screen.getByRole('button', { name: 'हिन्दी' }));
    expect(
      await screen.findByText(TRANSLATIONS.hi.voiceAssistant.panelTitle)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: new RegExp(TRANSLATIONS.hi.common.onlineLabel) }));
    expect(
      await screen.findByText(TRANSLATIONS.hi.voiceAssistant.errors.OFFLINE_STT_UNAVAILABLE)
    ).toBeInTheDocument();

    // Manual selection works cleanly despite mic denial & offline mode
    await user.click(screen.getByLabelText(TRANSLATIONS.hi.symptomAssessment.categories.fever));
    expect(screen.getByLabelText(TRANSLATIONS.hi.symptomAssessment.categories.fever)).toBeChecked();
  });
});
