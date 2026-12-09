import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  Keyboard,
  Mic,
  RotateCcw,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { FollowUpQuestionKey } from '../../types/symptoms';
import { defaultSpeechRecognitionProvider } from '../../services/voice/speechRecognitionService';
import { defaultSpeechSynthesisProvider } from '../../services/voice/speechSynthesisService';
import { detectVoiceCapabilities } from '../../services/voice/voiceCapabilityService';
import { interpretSpokenAnswerForStep } from '../../services/voice/voiceService';
import {
  SpeechRecognitionProvider,
  SpeechSynthesisProvider,
  VoiceCapabilities,
  VoiceConsentStatus,
  VoiceErrorCode,
  VoiceParsedStepProposal,
  VoiceRecognitionState,
  VoiceSynthesisState,
  languageToVoiceLocale,
} from '../../services/voice/voiceTypes';
import { VoiceLanguageSelector } from './VoiceLanguageSelector';
import { VoiceControlButton } from './VoiceControlButton';
import { ListeningIndicator } from './ListeningIndicator';
import { VoiceFallbackNotice } from './VoiceFallbackNotice';
import { SpeechRecognitionResult } from './SpeechRecognitionResult';
import { VoiceConfirmation } from './VoiceConfirmation';

interface VoiceAssistantProps {
  step: number;
  followUpQuestions?: FollowUpQuestionKey[];
  onConfirmAnswer: (proposal: VoiceParsedStepProposal) => void;
  recognitionProvider?: SpeechRecognitionProvider;
  synthesisProvider?: SpeechSynthesisProvider;
}

export const VoiceAssistant: React.FC<VoiceAssistantProps> = ({
  step,
  followUpQuestions = [],
  onConfirmAnswer,
  recognitionProvider = defaultSpeechRecognitionProvider,
  synthesisProvider = defaultSpeechSynthesisProvider,
}) => {
  const { t, language, effectiveOnline } = useKiosk();
  const selectId = useId();

  const [capabilities, setCapabilities] = useState<VoiceCapabilities>({
    sttSupported: recognitionProvider.isSupported(),
    ttsSupported: synthesisProvider.isSupported(),
    sttUsableOnline: false,
    backendSttAvailable: false,
    backendTtsAvailable: false,
    localOfflineSttAvailable: false,
    localOfflineTtsAvailable: false,
    activeSttProvider: 'browser_web_speech',
    activeTtsProvider: 'browser_speech_synthesis',
    ttsVoiceAvailable: false,
    matchedTtsVoiceName: null,
    micPermission: 'unknown',
    hasAudioInputDevice: null,
    targetLocale: languageToVoiceLocale(language),
    audioActivated: false,
    perLocaleTts: {
      'kn-IN': { locale: 'kn-IN', ttsAvailable: false, voiceName: null, voiceLang: null, isLocalVoice: false },
      'hi-IN': { locale: 'hi-IN', ttsAvailable: false, voiceName: null, voiceLang: null, isLocalVoice: false },
      'en-IN': { locale: 'en-IN', ttsAvailable: false, voiceName: null, voiceLang: null, isLocalVoice: false },
    },
  });

  const [consentStatus, setConsentStatus] = useState<VoiceConsentStatus>('pending');
  const [manualModePreferred, setManualModePreferred] = useState<boolean>(false);
  const [recognitionState, setRecognitionState] = useState<VoiceRecognitionState>('idle');
  const [synthesisState, setSynthesisState] = useState<VoiceSynthesisState>('idle');
  const [errorCode, setErrorCode] = useState<VoiceErrorCode | null>(null);
  const [pendingTranscript, setPendingTranscript] = useState<string>('');
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [confirmedNotice, setConfirmedNotice] = useState<boolean>(false);
  const [targetFollowUp, setTargetFollowUp] = useState<FollowUpQuestionKey | undefined>(
    followUpQuestions[0]
  );

  useEffect(() => {
    setTargetFollowUp((prev) =>
      prev && followUpQuestions.includes(prev) ? prev : followUpQuestions[0]
    );
  }, [followUpQuestions]);

  const refreshCapabilities = useCallback(async () => {
    const detected = await detectVoiceCapabilities(language, effectiveOnline);
    const ttsCheck = synthesisProvider.hasVoiceForLocale(languageToVoiceLocale(language));
    setCapabilities({
      ...detected,
      sttSupported: recognitionProvider.isSupported(),
      ttsSupported: synthesisProvider.isSupported(),
      ttsVoiceAvailable: ttsCheck.available || detected.ttsVoiceAvailable,
      matchedTtsVoiceName: ttsCheck.voiceName ?? detected.matchedTtsVoiceName,
    });
  }, [language, effectiveOnline, recognitionProvider, synthesisProvider]);

  useEffect(() => {
    void refreshCapabilities();
    if (
      typeof window !== 'undefined' &&
      typeof window.speechSynthesis?.addEventListener === 'function'
    ) {
      const handler = () => void refreshCapabilities();
      window.speechSynthesis.addEventListener('voiceschanged', handler);
      return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', handler);
    }
    return undefined;
  }, [refreshCapabilities]);

  // Stop active audio/mic cleanly on step transitions or unmount
  useEffect(() => {
    recognitionProvider.cancelListening();
    synthesisProvider.stop();
    setRecognitionState('idle');
    setSynthesisState('idle');
    setPendingTranscript('');
    setIsEditing(false);
    setErrorCode(null);
    setConfirmedNotice(false);
    return () => {
      recognitionProvider.cancelListening();
      synthesisProvider.stop();
    };
  }, [step, recognitionProvider, synthesisProvider]);

  const stepPromptText = useMemo(() => {
    switch (step) {
      case 1:
        return t.voiceAssistant.stepSpokenPrompts.intro;
      case 2:
        return t.voiceAssistant.stepSpokenPrompts.symptoms;
      case 3:
        return t.voiceAssistant.stepSpokenPrompts.duration;
      case 4:
        return t.voiceAssistant.stepSpokenPrompts.severity;
      case 5:
        return t.voiceAssistant.stepSpokenPrompts.progression;
      case 6: {
        const questionText = targetFollowUp
          ? t.symptomAssessment.followUps[targetFollowUp]
          : '';
        return `${questionText} ${t.voiceAssistant.stepSpokenPrompts.additional}`.trim();
      }
      default:
        return '';
    }
  }, [step, t, targetFollowUp]);

  const parsedProposal = useMemo(
    () => interpretSpokenAnswerForStep(step, pendingTranscript, language, targetFollowUp),
    [step, pendingTranscript, language, targetFollowUp]
  );

  const handleSpeakInstruction = useCallback(
    (textToSpeak: string) => {
      setErrorCode(null);
      const locale = languageToVoiceLocale(language);
      synthesisProvider.speak(textToSpeak, locale, {
        onStart: () => setSynthesisState('speaking'),
        onEnd: () => setSynthesisState('idle'),
        onError: (code) => {
          setSynthesisState('unavailable');
          setErrorCode(code);
        },
      });
    },
    [language, synthesisProvider]
  );

  const handleStopSpeaking = () => {
    synthesisProvider.stop();
    setSynthesisState('idle');
  };

  const handleStartListening = () => {
    setErrorCode(null);
    setConfirmedNotice(false);
    setIsEditing(false);
    setManualModePreferred(false);

    if (consentStatus !== 'granted') {
      return;
    }

    if (!effectiveOnline) {
      setRecognitionState('error');
      setErrorCode('OFFLINE_STT_UNAVAILABLE');
      return;
    }

    if (!recognitionProvider.isSupported()) {
      setRecognitionState('error');
      setErrorCode('UNSUPPORTED_BROWSER');
      return;
    }

    if (capabilities.micPermission === 'denied') {
      setRecognitionState('error');
      setErrorCode('PERMISSION_DENIED');
      return;
    }

    if (capabilities.hasAudioInputDevice === false) {
      setRecognitionState('error');
      setErrorCode('NO_MICROPHONE');
      return;
    }

    synthesisProvider.stop();
    setSynthesisState('idle');

    const locale = languageToVoiceLocale(language);
    recognitionProvider.startListening(locale, {
      onStart: () => {
        setRecognitionState('listening');
      },
      onResult: (result) => {
        setPendingTranscript(result.transcript);
        setRecognitionState('recognized_pending_confirm');
        // Read the recognized answer back to the patient when TTS is available for the active language
        const ttsCheck = synthesisProvider.hasVoiceForLocale(locale);
        if (ttsCheck.available) {
          const readBackText = `${t.voiceAssistant.readBackPrefix} ${result.transcript}. ${t.voiceAssistant.readBackSuffix}`;
          synthesisProvider.speak(readBackText, locale, {
            onStart: () => setSynthesisState('speaking'),
            onEnd: () => setSynthesisState('idle'),
            onError: () => setSynthesisState('idle'),
          });
        }
      },
      onError: (code) => {
        setRecognitionState(code === 'USER_CANCELLED' ? 'stopped' : 'error');
        setErrorCode(code);
        if (code === 'PERMISSION_DENIED') {
          setCapabilities((prev) => ({ ...prev, micPermission: 'denied' }));
        }
      },
    });
  };

  const handleStopListening = () => {
    recognitionProvider.stopListening();
  };

  const handleCancelListening = () => {
    recognitionProvider.cancelListening();
    setRecognitionState('stopped');
    setErrorCode('USER_CANCELLED');
  };

  const handleConfirm = () => {
    if (parsedProposal.ambiguous || !pendingTranscript.trim()) {
      return;
    }
    synthesisProvider.stop();
    setSynthesisState('idle');
    onConfirmAnswer(parsedProposal);
    setPendingTranscript('');
    setIsEditing(false);
    setRecognitionState('idle');
    setConfirmedNotice(true);
  };

  const handleTryAgain = () => {
    setPendingTranscript('');
    setIsEditing(false);
    setConfirmedNotice(false);
    handleStartListening();
  };

  const handleSwitchToManual = () => {
    recognitionProvider.cancelListening();
    synthesisProvider.stop();
    setRecognitionState('idle');
    setSynthesisState('idle');
    setPendingTranscript('');
    setIsEditing(false);
    setErrorCode(null);
    setManualModePreferred(true);
  };

  // Proactive clear status notice if browser cannot support speech or offline
  const proactiveBannerCode: VoiceErrorCode | null = useMemo(() => {
    if (errorCode) return errorCode;
    if (consentStatus === 'granted' && !effectiveOnline) return 'OFFLINE_STT_UNAVAILABLE';
    if (consentStatus === 'granted' && !capabilities.sttSupported) return 'UNSUPPORTED_BROWSER';
    if (consentStatus === 'granted' && capabilities.hasAudioInputDevice === false) {
      return 'NO_MICROPHONE';
    }
    if (consentStatus === 'granted' && capabilities.micPermission === 'denied') {
      return 'PERMISSION_DENIED';
    }
    return null;
  }, [errorCode, consentStatus, effectiveOnline, capabilities]);

  return (
    <section
      aria-label={t.voiceAssistant.panelTitle}
      className="space-y-4 rounded-2xl border-2 border-teal-200 bg-teal-50/50 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {t.voiceAssistant.panelTitle}
          </h2>
          <p className="mt-0.5 text-sm text-slate-700">{t.voiceAssistant.panelSubtitle}</p>
        </div>
      </div>

      <VoiceLanguageSelector
        targetLocale={capabilities.targetLocale}
        ttsVoiceAvailable={capabilities.ttsVoiceAvailable}
        onLanguageChanged={() => {
          synthesisProvider.stop();
          recognitionProvider.cancelListening();
          setRecognitionState('idle');
          setSynthesisState('idle');
          setErrorCode(null);
        }}
      />

      {/* Text-to-Speech Guidance Controls (safe without STT consent) */}
      <div className="flex flex-wrap items-center gap-2.5">
        <VoiceControlButton
          label={t.voiceAssistant.listenInstructionCta}
          onClick={() => handleSpeakInstruction(stepPromptText)}
          variant="secondary"
          disabled={!capabilities.ttsSupported}
          icon={<Volume2 className="h-4 w-4 text-teal-700" aria-hidden="true" />}
        />

        <VoiceControlButton
          label={t.voiceAssistant.repeatInstructionCta}
          onClick={() => handleSpeakInstruction(stepPromptText)}
          variant="secondary"
          disabled={!capabilities.ttsSupported}
          icon={<RotateCcw className="h-4 w-4 text-slate-700" aria-hidden="true" />}
        />

        {synthesisState === 'speaking' && (
          <VoiceControlButton
            label={t.voiceAssistant.stopSpeakingCta}
            onClick={handleStopSpeaking}
            variant="danger"
            icon={<VolumeX className="h-4 w-4" aria-hidden="true" />}
          />
        )}
      </div>

      {/* Explicit Voice Privacy Consent Gate before microphone capture */}
      {consentStatus === 'pending' && (
        <div className="rounded-xl border-2 border-slate-300 bg-white p-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
            <div className="space-y-2 text-sm text-slate-800">
              <h3 className="font-bold text-slate-900">{t.voiceAssistant.consentTitle}</h3>
              <p className="leading-relaxed">{t.voiceAssistant.consentBody}</p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                setConsentStatus('granted');
                setManualModePreferred(false);
                setErrorCode(null);
              }}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-800"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              <span>{t.voiceAssistant.consentAllowCta}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setConsentStatus('declined');
                setManualModePreferred(true);
              }}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border-2 border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-slate-100"
            >
              <Keyboard className="h-4 w-4" aria-hidden="true" />
              <span>{t.voiceAssistant.consentDeclineCta}</span>
            </button>
          </div>
        </div>
      )}

      {consentStatus === 'declined' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800">
          <span>{t.voiceAssistant.consentDeclinedStatus}</span>
          <button
            type="button"
            onClick={() => {
              setConsentStatus('granted');
              setManualModePreferred(false);
              setErrorCode(null);
            }}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-900 hover:bg-slate-100"
          >
            {t.voiceAssistant.consentAllowCta}
          </button>
        </div>
      )}

      {consentStatus === 'granted' && (
        <div className="space-y-3">
          {/* Step 6 target follow-up question selector so mapped Yes/No applies unambiguously */}
          {step === 6 && followUpQuestions.length > 0 && targetFollowUp && (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <label htmlFor={selectId} className="block text-xs font-bold text-slate-700">
                {t.voiceAssistant.followUpTargetLabel}
              </label>
              <select
                id={selectId}
                value={targetFollowUp}
                onChange={(e) => setTargetFollowUp(e.target.value as FollowUpQuestionKey)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
              >
                {followUpQuestions.map((qKey) => (
                  <option key={qKey} value={qKey}>
                    {t.symptomAssessment.followUps[qKey]}
                  </option>
                ))}
              </select>
            </div>
          )}

          <ListeningIndicator
            recognitionState={recognitionState}
            synthesisState={synthesisState}
            micPermission={capabilities.micPermission}
          />

          {/* Step 2..6 Speech Capture Controls */}
          {step >= 2 && step <= 6 && (
            <div className="flex flex-wrap items-center gap-2.5">
              {recognitionState !== 'listening' ? (
                <VoiceControlButton
                  label={t.voiceAssistant.startListeningCta}
                  onClick={handleStartListening}
                  variant="primary"
                  icon={<Mic className="h-5 w-5" aria-hidden="true" />}
                />
              ) : (
                <>
                  <VoiceControlButton
                    label={t.voiceAssistant.stopListeningCta}
                    onClick={handleStopListening}
                    variant="secondary"
                    pressed={true}
                    icon={<Square className="h-4 w-4" aria-hidden="true" />}
                  />
                  <VoiceControlButton
                    label={t.voiceAssistant.cancelListeningCta}
                    onClick={handleCancelListening}
                    variant="danger"
                    icon={<Mic className="h-4 w-4" aria-hidden="true" />}
                  />
                </>
              )}

              <VoiceControlButton
                label={t.voiceAssistant.switchManualCta}
                onClick={handleSwitchToManual}
                variant="secondary"
                pressed={manualModePreferred}
                icon={<Keyboard className="h-4 w-4" aria-hidden="true" />}
              />
            </div>
          )}

          {proactiveBannerCode && (
            <VoiceFallbackNotice
              errorCode={proactiveBannerCode}
              onSwitchToManual={handleSwitchToManual}
            />
          )}

          {recognitionState === 'recognized_pending_confirm' && (
            <div className="space-y-3">
              <SpeechRecognitionResult
                transcript={pendingTranscript}
                isEditing={isEditing}
                onTranscriptChange={setPendingTranscript}
                parsedProposal={parsedProposal}
              />

              <VoiceConfirmation
                canConfirm={!parsedProposal.ambiguous && Boolean(pendingTranscript.trim())}
                isEditing={isEditing}
                onConfirm={handleConfirm}
                onTryAgain={handleTryAgain}
                onToggleEdit={() => setIsEditing((prev) => !prev)}
                onSwitchToManual={handleSwitchToManual}
              />
            </div>
          )}

          {confirmedNotice && (
            <p
              role="status"
              className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-sm font-bold text-emerald-900"
            >
              {t.voiceAssistant.confirmedNotice}
            </p>
          )}
        </div>
      )}

      <p className="text-xs font-medium text-slate-700">{t.voiceAssistant.safetyRuleNotice}</p>
    </section>
  );
};
