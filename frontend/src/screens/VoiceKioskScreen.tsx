import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  Languages,
  Loader2,
  LogOut,
  ShieldCheck,
  UserCheck,
  UserPlus,
  WifiOff,
} from 'lucide-react';
import { useKiosk } from '../context/KioskContext';
import { LANGUAGE_OPTIONS } from '../i18n/translations';
import { patientService } from '../services/patientService';
import { symptomService } from '../services/symptomService';
import { reportService } from '../services/reportService';
import { careGuidanceService } from '../services/careGuidanceService';
import { vitalsService } from '../services/vitalsService';
import { LanguageCode } from '../types/kiosk';
import { GenderOption, PatientRecord } from '../types/patient';
import { DoctorCareGuidanceOut } from '../types/careGuidance';
import {
  DurationCode,
  ProgressionCode,
  SeverityCode,
  SymptomCategoryCode,
} from '../types/symptoms';
import { VitalReadingPacket } from '../types/vitals';
import { kioskAudioActivation } from '../services/voice/audioActivationService';
import {
  coordinatedSpeechRecognitionProvider,
  defaultSpeechRecognitionProvider,
} from '../services/voice/speechRecognitionService';
import { coordinatedSpeechSynthesisProvider } from '../services/voice/speechSynthesisService';
import { detectVoiceCapabilities } from '../services/voice/voiceCapabilityService';
import {
  SpeechRecognitionProvider,
  SpeechSynthesisProvider,
  VoiceCapabilities,
  VoiceErrorCode,
  languageToVoiceLocale,
} from '../services/voice/voiceTypes';
import { LocalPresenceDetector } from '../services/camera/presenceDetectionService';
import { VisitorPresenceState } from '../services/camera/cameraTypes';
import {
  ConversationMessage,
  ConversationStage,
  ConversationalIntakeDraft,
  PendingConfirmationDraft,
  RobotState,
  createInitialIntakeDraft,
} from '../services/conversation/conversationTypes';
import { interpretConversationInput } from '../services/conversation/conversationInterpreter';
import {
  buildSpokenReportExplanation,
  buildStageRobotPrompt,
} from '../services/conversation/conversationFlow';
import {
  determineNextSymptomFollowUpStage,
  stageToDefaultRobotState,
} from '../services/conversation/conversationStateMachine';
import { validateConversationalRegistration } from '../services/conversation/conversationValidation';
import { AarogyaRobot } from '../components/assistant/AarogyaRobot';
import { AssistantControls } from '../components/assistant/AssistantControls';
import { AssistantConversation } from '../components/assistant/AssistantConversation';
import { AssistantAccessibility } from '../components/assistant/AssistantAccessibility';
import { ReportDisclaimer } from '../components/reports/ReportDisclaimer';
import { VitalMeasurementsSection } from '../components/reports/VitalMeasurementsSection';
import { PreliminaryResultSection } from '../components/reports/PreliminaryResultSection';
import { HealthcareReviewSection } from '../components/reports/HealthcareReviewSection';
import { DoctorCareGuidanceSection } from '../components/reports/DoctorCareGuidanceSection';
import { ReportActions } from '../components/reports/ReportActions';
import { SimulationModeBanner } from '../components/vitals/SimulationModeBanner';

interface VoiceKioskScreenProps {
  recognitionProvider?: SpeechRecognitionProvider;
  synthesisProvider?: SpeechSynthesisProvider;
}

const DURATIONS: DurationCode[] = [
  'today',
  '1_2_days',
  '3_7_days',
  'more_than_week',
  'more_than_month',
  'not_sure',
];

const SEVERITIES: SeverityCode[] = ['mild', 'moderate', 'severe', 'very_severe', 'not_sure'];
const PROGRESSIONS: ProgressionCode[] = [
  'getting_better',
  'staying_same',
  'getting_worse',
  'comes_and_goes',
  'not_sure',
];

const QUICK_SYMPTOMS: SymptomCategoryCode[] = [
  'fever',
  'cough',
  'headache',
  'body_pain',
  'difficulty_breathing',
  'chest_discomfort',
  'stomach_pain',
  'vomiting',
  'dizziness',
  'weakness',
];

export const VoiceKioskScreen: React.FC<VoiceKioskScreenProps> = ({
  recognitionProvider = coordinatedSpeechRecognitionProvider,
  synthesisProvider = coordinatedSpeechSynthesisProvider,
}) => {
  const {
    t,
    language,
    setLanguage,
    effectiveOnline,
    activePatient,
    selectActivePatient,
    clearActivePatient,
    setLastSymptomAssessment,
    lastScreeningReport,
    setLastScreeningReport,
    cameraEnabled,
    cameraStatus,
    cameraStream,
    disableCameraPresence,
  } = useKiosk();

  const [stage, setStage] = useState<ConversationStage>(() =>
    lastScreeningReport ? 'RESULT_AND_REPORT' : 'IDLE'
  );
  const [robotState, setRobotState] = useState<RobotState>(() =>
    lastScreeningReport ? 'RESULT_EXPLANATION' : 'IDLE'
  );
  const [draft, setDraft] = useState<ConversationalIntakeDraft>(createInitialIntakeDraft);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmationDraft | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [interimTranscript, setInterimTranscript] = useState<string>('');
  const [isListening, setIsListening] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [voiceErrorCode, setVoiceErrorCode] = useState<VoiceErrorCode | null>(null);

  // Accessibility states
  const [largeText, setLargeText] = useState<boolean>(false);
  const [highContrast, setHighContrast] = useState<boolean>(false);
  const [audioMuted, setAudioMuted] = useState<boolean>(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(() =>
    kioskAudioActivation.wasAutoplayBlocked()
  );

  // Returning lookup + consent + vitals + report states
  const [returningQuery, setReturningQuery] = useState<string>('');
  const [returningMatches, setReturningMatches] = useState<PatientRecord[]>([]);
  const [consentChecked, setConsentChecked] = useState<boolean>(false);
  const [savingPatient, setSavingPatient] = useState<boolean>(false);
  const [liveVitalPacket, setLiveVitalPacket] = useState<VitalReadingPacket | null>(null);
  const [simulatingVitals, setSimulatingVitals] = useState<boolean>(false);
  const [processingAssessment, setProcessingAssessment] = useState<boolean>(false);
  const [careGuidances, setCareGuidances] = useState<DoctorCareGuidanceOut[]>([]);
  const [departurePromptVisible, setDeparturePromptVisible] = useState<boolean>(false);

  // Presence & audio capabilities
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const presenceDetectorRef = useRef<LocalPresenceDetector>(new LocalPresenceDetector());
  const [presenceState, setPresenceState] = useState<VisitorPresenceState>('manual_only');

  const [voiceCapabilities, setVoiceCapabilities] = useState<VoiceCapabilities>({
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
    audioActivated: kioskAudioActivation.isActivated(),
    perLocaleTts: {
      'kn-IN': { locale: 'kn-IN', ttsAvailable: false, voiceName: null, voiceLang: null, isLocalVoice: false },
      'hi-IN': { locale: 'hi-IN', ttsAvailable: false, voiceName: null, voiceLang: null, isLocalVoice: false },
      'en-IN': { locale: 'en-IN', ttsAvailable: false, voiceName: null, voiceLang: null, isLocalVoice: false },
    },
  });

  const appendMessage = useCallback(
    (sender: 'robot' | 'patient', text: string, langCode: LanguageCode = language) => {
      if (!text.trim()) return;
      setMessages((prev) => [
        ...prev.slice(-19),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          sender,
          text: text.trim(),
          language: langCode,
          timestamp: new Date().toISOString(),
        },
      ]);
    },
    [language]
  );

  // Refresh voice capabilities cleanly on language or network change
  const refreshVoiceCaps = useCallback(async () => {
    const caps = await detectVoiceCapabilities(language, effectiveOnline);
    coordinatedSpeechRecognitionProvider.setBackendSttAvailable(caps.backendSttAvailable);
    coordinatedSpeechSynthesisProvider.setBackendTtsAvailable(caps.backendTtsAvailable);
    const ttsLocal = synthesisProvider.hasVoiceForLocale(languageToVoiceLocale(language));
    setVoiceCapabilities({
      ...caps,
      sttSupported: recognitionProvider.isSupported(),
      ttsSupported: synthesisProvider.isSupported(),
      ttsVoiceAvailable: ttsLocal.available || caps.ttsVoiceAvailable,
      matchedTtsVoiceName: ttsLocal.voiceName ?? caps.matchedTtsVoiceName,
    });
  }, [language, effectiveOnline, recognitionProvider, synthesisProvider]);

  useEffect(() => {
    void refreshVoiceCaps();
    return kioskAudioActivation.subscribe((st) => {
      setAutoplayBlocked(st.blocked);
    });
  }, [refreshVoiceCaps]);

  const speakText = useCallback(
    (text: string, langOverride?: LanguageCode) => {
      const clean = text.trim();
      if (!clean || audioMuted) return;
      const targetLang = langOverride ?? language;
      const locale = languageToVoiceLocale(targetLang);
      const voiceCheck = synthesisProvider.hasVoiceForLocale(locale);
      if (!voiceCheck.available) {
        return;
      }
      synthesisProvider.speak(clean, locale, {
        onStart: () => {
          setIsSpeaking(true);
          setAutoplayBlocked(false);
        },
        onEnd: () => {
          setIsSpeaking(false);
        },
        onError: (code) => {
          setIsSpeaking(false);
          if (code === 'AUTOPLAY_BLOCKED') {
            setAutoplayBlocked(true);
          }
        },
      });
    },
    [audioMuted, language, synthesisProvider]
  );

  const currentPrompt = useMemo(
    () => buildStageRobotPrompt(stage, language, draft, draft.activeFollowUpKey),
    [stage, language, draft]
  );

  const advanceToStage = useCallback(
    (
      nextStage: ConversationStage,
      nextDraft: ConversationalIntakeDraft = draft,
      langOverride?: LanguageCode
    ) => {
      const useLang = langOverride ?? language;
      recognitionProvider.cancelListening();
      setIsListening(false);
      setInterimTranscript('');
      setPendingConfirm(null);
      setErrorBanner(null);
      setVoiceErrorCode(null);
      setStage(nextStage);
      setRobotState(stageToDefaultRobotState(nextStage));

      const prompt = buildStageRobotPrompt(
        nextStage,
        useLang,
        nextDraft,
        nextDraft.activeFollowUpKey
      );
      appendMessage('robot', prompt, useLang);
      speakText(prompt, useLang);
    },
    [draft, language, recognitionProvider, appendMessage, speakText]
  );

  // Clean up mic, speech, simulation, and camera detector on unmount
  useEffect(() => {
    const detector = presenceDetectorRef.current;
    return () => {
      recognitionProvider.cancelListening();
      synthesisProvider.stop();
      detector.stopMonitoring();
      defaultSpeechRecognitionProvider.cancelListening();
    };
  }, [recognitionProvider, synthesisProvider]);

  // Attach camera stream locally and run optical motion presence detector when armed
  useEffect(() => {
    const detector = presenceDetectorRef.current;
    if (!cameraEnabled || !cameraStream) {
      detector.stopMonitoring();
      setPresenceState('manual_only');
      return;
    }

    const videoEl = videoRef.current;
    if (videoEl) {
      videoEl.srcObject = cameraStream;
      void videoEl.play().catch(() => {});
      detector.startMonitoring(videoEl, {
        onPresenceChange: (nextState) => {
          setPresenceState(nextState);
        },
        onNewVisitorGreetingReady: () => {
          if (stage === 'IDLE') {
            setRobotState('VISITOR_DETECTED');
            window.setTimeout(() => {
              advanceToStage('GREETING', createInitialIntakeDraft());
              window.setTimeout(() => {
                setStage('LANGUAGE_CHOICE');
                setRobotState('LANGUAGE_SELECTION');
              }, 300);
            }, 350);
          }
        },
        onVisitorDepartedCandidate: () => {
          if (stage !== 'IDLE') {
            setDeparturePromptVisible(true);
          }
        },
      });
    }

    return () => {
      detector.stopMonitoring();
    };
  }, [cameraEnabled, cameraStream, stage, advanceToStage]);

  // Poll latest vitals calmly during VITALS_GUIDANCE
  useEffect(() => {
    if (stage !== 'VITALS_GUIDANCE' || !activePatient) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const list = await vitalsService.getPatientVitals(activePatient.id, 1);
        if (!cancelled && Array.isArray(list) && list.length > 0) {
          setLiveVitalPacket(list[0]);
        }
      } catch {
        // Offline/empty fallback handled gracefully
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 2200);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [stage, activePatient]);

  const handleStartManualOrVoiceCheckup = async () => {
    await kioskAudioActivation.activateFromUserGesture();
    presenceDetectorRef.current.markManualVisitorActive();
    setDeparturePromptVisible(false);
    setDraft(createInitialIntakeDraft());
    advanceToStage('LANGUAGE_CHOICE', createInitialIntakeDraft());
  };

  const handleSelectLanguageAndBegin = (langCode: LanguageCode) => {
    setLanguage(langCode);
    const freshDraft = createInitialIntakeDraft();
    setDraft(freshDraft);
    advanceToStage('SYMPTOM_DISCOVERY', freshDraft, langCode);
  };

  const handleEndSessionSafely = useCallback(
    (releaseCam = false) => {
      recognitionProvider.cancelListening();
      synthesisProvider.stop();
      if (simulatingVitals) {
        void vitalsService.stopSimulation().catch(() => {});
        setSimulatingVitals(false);
      }
      if (releaseCam && cameraEnabled) {
        disableCameraPresence();
      }
      presenceDetectorRef.current.resetSession();
      clearActivePatient();
      setDraft(createInitialIntakeDraft());
      setPendingConfirm(null);
      setMessages([]);
      setLiveVitalPacket(null);
      setCareGuidances([]);
      setReturningMatches([]);
      setReturningQuery('');
      setConsentChecked(false);
      setDeparturePromptVisible(false);
      setErrorBanner(null);
      setVoiceErrorCode(null);
      setStage('IDLE');
      setRobotState('IDLE');
    },
    [
      recognitionProvider,
      synthesisProvider,
      simulatingVitals,
      cameraEnabled,
      disableCameraPresence,
      clearActivePatient,
    ]
  );

  // Process parsed confirmation or manual typed text
  const commitEvaluatedInput = useCallback(
    (proposal: PendingConfirmationDraft) => {
      appendMessage('patient', proposal.rawTranscript);
      setPendingConfirm(null);

      if (stage === 'LANGUAGE_CHOICE' && proposal.extractedText) {
        const chosen = proposal.extractedText as LanguageCode;
        setLanguage(chosen);
        advanceToStage('SYMPTOM_DISCOVERY', draft, chosen);
        return;
      }

      if (stage === 'SYMPTOM_DISCOVERY' || stage === 'SYMPTOM_CONFIRM') {
        const updatedDraft: ConversationalIntakeDraft = {
          ...draft,
          selectedCategories: proposal.extractedCategories ?? draft.selectedCategories,
          freeTextDescription: proposal.extractedText ?? proposal.rawTranscript,
          durationCode: proposal.extractedDuration ?? draft.durationCode,
          severity: proposal.extractedSeverity ?? draft.severity,
          progression: proposal.extractedProgression ?? draft.progression,
          voiceConfirmedUsed: true,
        };
        setDraft(updatedDraft);
        const nextStep = determineNextSymptomFollowUpStage(updatedDraft, Boolean(activePatient));
        const finalDraft = { ...updatedDraft, activeFollowUpKey: nextStep.nextFollowUpKey };
        setDraft(finalDraft);
        advanceToStage(nextStep.stage, finalDraft);
        return;
      }

      if (stage === 'FOLLOWUP_DURATION' && proposal.extractedDuration) {
        const updatedDraft = {
          ...draft,
          durationCode: proposal.extractedDuration,
          voiceConfirmedUsed: true,
        };
        const nextStep = determineNextSymptomFollowUpStage(updatedDraft, Boolean(activePatient));
        const finalDraft = { ...updatedDraft, activeFollowUpKey: nextStep.nextFollowUpKey };
        setDraft(finalDraft);
        advanceToStage(nextStep.stage, finalDraft);
        return;
      }

      if (stage === 'FOLLOWUP_SEVERITY' && proposal.extractedSeverity) {
        const updatedDraft = {
          ...draft,
          severity: proposal.extractedSeverity,
          voiceConfirmedUsed: true,
        };
        const nextStep = determineNextSymptomFollowUpStage(updatedDraft, Boolean(activePatient));
        const finalDraft = { ...updatedDraft, activeFollowUpKey: nextStep.nextFollowUpKey };
        setDraft(finalDraft);
        advanceToStage(nextStep.stage, finalDraft);
        return;
      }

      if (stage === 'FOLLOWUP_PROGRESSION' && proposal.extractedProgression) {
        const updatedDraft = {
          ...draft,
          progression: proposal.extractedProgression,
          voiceConfirmedUsed: true,
        };
        const nextStep = determineNextSymptomFollowUpStage(updatedDraft, Boolean(activePatient));
        const finalDraft = { ...updatedDraft, activeFollowUpKey: nextStep.nextFollowUpKey };
        setDraft(finalDraft);
        advanceToStage(nextStep.stage, finalDraft);
        return;
      }

      if (stage === 'FOLLOWUP_RED_FLAG' && draft.activeFollowUpKey && proposal.extractedYesNo) {
        const updatedDraft: ConversationalIntakeDraft = {
          ...draft,
          additionalAnswers: {
            ...draft.additionalAnswers,
            [draft.activeFollowUpKey]: proposal.extractedYesNo,
          },
          voiceConfirmedUsed: true,
        };
        const nextStep = determineNextSymptomFollowUpStage(updatedDraft, Boolean(activePatient));
        const finalDraft = { ...updatedDraft, activeFollowUpKey: nextStep.nextFollowUpKey };
        setDraft(finalDraft);
        advanceToStage(nextStep.stage, finalDraft);
        return;
      }

      if (stage === 'REG_NAME' && proposal.extractedText) {
        const updated = { ...draft, fullName: proposal.extractedText, voiceConfirmedUsed: true };
        setDraft(updated);
        advanceToStage('REG_AGE', updated);
        return;
      }

      if (stage === 'REG_AGE' && proposal.extractedAge !== null && proposal.extractedAge !== undefined) {
        const updated = { ...draft, ageYears: proposal.extractedAge, voiceConfirmedUsed: true };
        setDraft(updated);
        advanceToStage('REG_GENDER', updated);
        return;
      }

      if (stage === 'REG_GENDER' && proposal.extractedGender) {
        const updated = { ...draft, gender: proposal.extractedGender, voiceConfirmedUsed: true };
        setDraft(updated);
        advanceToStage('REG_VILLAGE', updated);
        return;
      }

      if (stage === 'REG_VILLAGE' && proposal.extractedText) {
        const updated = {
          ...draft,
          villageLocation: proposal.extractedText,
          voiceConfirmedUsed: true,
        };
        setDraft(updated);
        advanceToStage('REG_MOBILE', updated);
        return;
      }

      if (stage === 'REG_MOBILE') {
        const updated = {
          ...draft,
          mobileNumber: proposal.extractedMobile ?? '',
          voiceConfirmedUsed: true,
        };
        setDraft(updated);
        advanceToStage('CONSENT', updated);
        return;
      }

      if (stage === 'RETURNING_LOOKUP' && proposal.rawTranscript.trim()) {
        setReturningQuery(proposal.rawTranscript.trim());
        void handleSearchReturning(proposal.rawTranscript.trim());
      }
    },
    [stage, draft, activePatient, appendMessage, setLanguage, advanceToStage]
  );

  const handleStartListeningTurn = async () => {
    await kioskAudioActivation.activateFromUserGesture();
    setErrorBanner(null);
    setVoiceErrorCode(null);

    if (!effectiveOnline && !voiceCapabilities.localOfflineSttAvailable) {
      setVoiceErrorCode('OFFLINE_STT_UNAVAILABLE');
      setErrorBanner(t.voiceAssistant.errors.OFFLINE_STT_UNAVAILABLE);
      setRobotState('ERROR');
      return;
    }

    if (!recognitionProvider.isSupported()) {
      setVoiceErrorCode('UNSUPPORTED_BROWSER');
      setErrorBanner(t.voiceAssistant.errors.UNSUPPORTED_BROWSER);
      setRobotState('ERROR');
      return;
    }

    synthesisProvider.stop();
    setIsSpeaking(false);

    const locale = languageToVoiceLocale(language);
    recognitionProvider.startListening(locale, {
      onStart: () => {
        setIsListening(true);
        setInterimTranscript('');
        setRobotState('LISTENING');
      },
      onInterimResult: (partial) => {
        setInterimTranscript(partial);
      },
      onResult: (result) => {
        setIsListening(false);
        setInterimTranscript('');
        setRobotState('PROCESSING');
        const proposal = interpretConversationInput(
          stage,
          result.transcript,
          language,
          draft.activeFollowUpKey
        );
        if (stage === 'CONSENT' && proposal.extractedYesNo === 'yes') {
          setConsentChecked(true);
        }
        setPendingConfirm(proposal);
        setRobotState('ASKING_QUESTION');

        const readBack = `${t.voiceAssistant.readBackPrefix} ${proposal.summaryText}. ${t.voiceAssistant.readBackSuffix}`;
        speakText(readBack);
      },
      onError: (code) => {
        setIsListening(false);
        setInterimTranscript('');
        if (code !== 'USER_CANCELLED') {
          setVoiceErrorCode(code);
          setErrorBanner(t.voiceAssistant.errors[code] ?? t.voiceKiosk.prompts.unclearRetry);
          setRobotState('ERROR');
        } else {
          setRobotState(stageToDefaultRobotState(stage));
        }
      },
    });
  };

  const handleTypedOrQuickSubmit = (text: string) => {
    const proposal = interpretConversationInput(stage, text, language, draft.activeFollowUpKey);
    if (proposal.ambiguous) {
      setErrorBanner(t.voiceKiosk.prompts.unclearRetry);
      setPendingConfirm(proposal);
      return;
    }
    commitEvaluatedInput(proposal);
  };

  const handleSearchReturning = async (queryText: string) => {
    setErrorBanner(null);
    try {
      const result = await patientService.searchPatients(queryText);
      setReturningMatches(result.matches);
      if (result.matches.length === 0) {
        setErrorBanner(t.returningPatient.noMatchTitle);
      }
    } catch {
      setErrorBanner(t.returningPatient.backendUnavailableError);
    }
  };

  const handleConfirmRegistrationAndConsent = async () => {
    const readyDraft: ConversationalIntakeDraft = {
      ...draft,
      consentAccepted: consentChecked,
    };
    const err = validateConversationalRegistration(readyDraft);
    if (err) {
      setErrorBanner(err);
      return;
    }

    setSavingPatient(true);
    setErrorBanner(null);
    try {
      const created = await patientService.createPatient({
        fullName: readyDraft.fullName.trim(),
        ageYears: readyDraft.ageYears,
        dateOfBirth: null,
        gender: readyDraft.gender as GenderOption,
        mobileNumber: readyDraft.mobileNumber.trim(),
        villageLocation: readyDraft.villageLocation.trim(),
        preferredLanguage: language,
        consent: {
          consentGiven: true,
          consentTimestamp: new Date().toISOString(),
          consentVersion: 'AAROGYAPOD-CONSENT-V1.0',
          consentLanguage: language,
          consentTextSnapshot: t.consent.points.join(' | '),
        },
        submissionKey: `m9-conv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
      selectActivePatient(created);
      setDraft(readyDraft);
      advanceToStage('VITALS_GUIDANCE', readyDraft);
    } catch {
      setErrorBanner(t.consent.storageSaveError);
    } finally {
      setSavingPatient(false);
    }
  };

  const handleStartSimulatedVitalsCheck = async () => {
    if (!activePatient) return;
    setErrorBanner(null);
    try {
      await vitalsService.startSimulation(activePatient.id, {
        intervalSeconds: 2.0,
        scenario: 'normal',
      });
      setSimulatingVitals(true);
    } catch {
      setErrorBanner(t.screeningReport.backendError);
    }
  };

  const handleFinishVitalsAndGenerateReport = async () => {
    if (!activePatient) return;
    if (simulatingVitals) {
      await vitalsService.stopSimulation().catch(() => {});
      setSimulatingVitals(false);
    }
    advanceToStage('ASSESSMENT_AND_REPORT');
    setProcessingAssessment(true);
    setErrorBanner(null);

    try {
      const assess = await symptomService.assessSymptoms({
        patient_id: activePatient.id,
        preferred_language: language,
        selected_categories:
          draft.selectedCategories.length > 0 ? draft.selectedCategories : ['other'],
        free_text_description: draft.freeTextDescription.trim() || null,
        duration_code: draft.durationCode ?? 'not_sure',
        severity: draft.severity ?? 'not_sure',
        progression: draft.progression ?? 'not_sure',
        additional_answers: draft.additionalAnswers,
        offline_mode: !effectiveOnline,
        request_ai_extraction: effectiveOnline,
        submission_key: `m9-assess-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
      setLastSymptomAssessment(assess);

      const report = await reportService.generateReport({
        patient_id: activePatient.id,
        symptom_assessment_id: assess.assessment_id,
        submission_key: `m9-rpt-${assess.assessment_id}`,
        voice_confirmed_used: draft.voiceConfirmedUsed,
      });
      setLastScreeningReport(report);

      // Load read-only clinician-approved care guidance if attached
      try {
        const guidanceList = await careGuidanceService.listApprovedForReport(report.report_id, {
          sessionToken: report.session_access_token,
        });
        setCareGuidances(guidanceList);
      } catch {
        setCareGuidances([]);
      }

      setStage('RESULT_AND_REPORT');
      setRobotState('RESULT_EXPLANATION');
      const spokenSummary = buildSpokenReportExplanation(report, language);
      appendMessage('robot', spokenSummary, language);
      speakText(spokenSummary, language);
    } catch {
      setRobotState('ERROR');
      setErrorBanner(t.screeningReport.backendError);
    } finally {
      setProcessingAssessment(false);
    }
  };

  const stageStepIndex = (() => {
    if (stage === 'IDLE' || stage === 'GREETING') return 0;
    if (stage === 'LANGUAGE_CHOICE') return 1;
    if (
      stage.startsWith('SYMPTOM') ||
      stage.startsWith('FOLLOWUP')
    ) {
      return 2;
    }
    if (
      stage === 'PATIENT_MODE' ||
      stage === 'RETURNING_LOOKUP' ||
      stage.startsWith('REG_') ||
      stage === 'CONSENT'
    ) {
      return 3;
    }
    if (stage === 'VITALS_GUIDANCE') return 4;
    return 5;
  })();

  const progressSteps = [
    t.voiceKiosk.stageProgressLabels.welcome,
    t.voiceKiosk.stageProgressLabels.language,
    t.voiceKiosk.stageProgressLabels.symptoms,
    t.voiceKiosk.stageProgressLabels.detailsConsent,
    t.voiceKiosk.stageProgressLabels.vitals,
    t.voiceKiosk.stageProgressLabels.report,
  ];

  return (
    <div
      className={`space-y-6 rounded-3xl p-2 sm:p-4 ${
        highContrast ? 'bg-slate-950 text-white' : ''
      }`}
    >
      {/* Hidden local-only optical presence video element (zero recording or transmission) */}
      <video ref={videoRef} muted playsInline className="sr-only" aria-hidden="true" />

      {/* Top Row: Compact Progress Bar + Accessibility Controls */}
      <div className="print-hidden flex flex-wrap items-center justify-between gap-3">
        <ol className="flex flex-wrap items-center gap-1.5" aria-label="Screening progress">
          {progressSteps.map((label, idx) => {
            const done = idx < stageStepIndex;
            const current = idx === stageStepIndex;
            return (
              <li
                key={label}
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  current
                    ? 'bg-teal-700 text-white'
                    : done
                      ? 'bg-emerald-100 text-emerald-950'
                      : 'bg-slate-200/80 text-slate-700'
                }`}
              >
                {idx + 1}. {label}
              </li>
            );
          })}
        </ol>

        <AssistantAccessibility
          largeText={largeText}
          onToggleLargeText={() => setLargeText((v) => !v)}
          highContrast={highContrast}
          onToggleHighContrast={() => setHighContrast((v) => !v)}
          audioMuted={audioMuted}
          onToggleMute={() => {
            if (!audioMuted) synthesisProvider.stop();
            setAudioMuted((m) => !m);
          }}
          autoplayBlocked={autoplayBlocked}
          onRecoverAudio={() => {
            void kioskAudioActivation.activateFromUserGesture().then(() => {
              setAutoplayBlocked(false);
              speakText(currentPrompt);
            });
          }}
        />
      </div>

      {/* Autoplay recovery banner when browser blocked unattended voice output */}
      {autoplayBlocked && !audioMuted && (
        <div
          role="status"
          className="print-hidden flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950"
        >
          <span>{t.voiceKiosk.audioAutoplayNotice}</span>
        </div>
      )}

      {/* Departure Check Prompt */}
      {departurePromptVisible && (
        <div
          role="dialog"
          aria-modal="false"
          className="print-hidden flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-sky-400 bg-sky-50 p-4 text-sky-950"
        >
          <span className="font-bold">{t.voiceKiosk.stillTherePrompt}</span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                presenceDetectorRef.current.markManualVisitorActive();
                setDeparturePromptVisible(false);
              }}
              className="kiosk-touch-target rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white"
            >
              {t.voiceKiosk.stayHereCta}
            </button>
            <button
              type="button"
              onClick={() => handleEndSessionSafely(false)}
              className="kiosk-touch-target rounded-xl border border-slate-400 bg-white px-4 py-2 text-sm font-bold text-slate-900"
            >
              {t.voiceKiosk.endSessionNowCta}
            </button>
          </div>
        </div>
      )}

      {/* Persistent Animated Robot Assistant */}
      {stage !== 'RESULT_AND_REPORT' && (
        <AarogyaRobot
          robotState={robotState}
          promptText={currentPrompt}
          interimTranscript={interimTranscript}
          pendingConfirmation={pendingConfirm}
          cameraStatus={cameraStatus}
          presenceState={presenceState}
          voiceCapabilities={voiceCapabilities}
          isListening={isListening}
          isSpeaking={isSpeaking}
          largeText={largeText}
          highContrast={highContrast}
        />
      )}

      {errorBanner && (
        <div
          role="alert"
          className="print-hidden flex items-center gap-2.5 rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950"
        >
          <AlertOctagon className="h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
          <span>
            {errorBanner} {voiceErrorCode ? `(${voiceErrorCode})` : ''}
          </span>
        </div>
      )}

      {/* STAGE 0: IDLE WELCOME (Walk-up entry without forms or patient login) */}
      {stage === 'IDLE' && (
        <section className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="grid items-center gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <h1
                id="main-content"
                tabIndex={-1}
                className="text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl"
              >
                {t.welcome.headline}
              </h1>
              <p className="text-base leading-relaxed text-slate-700 sm:text-lg">
                {t.welcome.subheadline}
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void handleStartManualOrVoiceCheckup()}
                  className="kiosk-touch-target inline-flex items-center gap-3 rounded-2xl bg-teal-700 px-8 py-4 text-lg font-bold text-white shadow-md hover:bg-teal-800"
                >
                  <span>{t.voiceKiosk.startVoiceSessionCta}</span>
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              {!effectiveOnline && (
                <div className="inline-flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-1.5 text-sm font-bold text-amber-950">
                  <WifiOff className="h-4 w-4 text-amber-800" aria-hidden="true" />
                  <span>{t.welcome.offlineReadyNote}</span>
                </div>
              )}
            </div>

            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 lg:col-span-5">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Languages className="h-4 w-4 text-teal-700" aria-hidden="true" />
                <span>{t.common.changeLanguage}</span>
              </div>
              <div className="space-y-2">
                {LANGUAGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => {
                      void kioskAudioActivation.activateFromUserGesture();
                      handleSelectLanguageAndBegin(opt.code);
                    }}
                    aria-pressed={language === opt.code}
                    className={`kiosk-touch-target flex w-full items-center justify-between rounded-xl border-2 px-4 py-3 text-start ${
                      language === opt.code
                        ? 'border-teal-700 bg-teal-50 text-teal-950'
                        : 'border-slate-300 bg-white text-slate-900 hover:border-teal-600'
                    }`}
                  >
                    <div>
                      <div className="text-lg font-bold">{opt.nativeName}</div>
                      <div className="text-xs font-medium text-slate-600">
                        {opt.englishName} · {opt.sampleGreeting}
                      </div>
                    </div>
                    {language === opt.code && (
                      <CheckCircle2 className="h-5 w-5 text-teal-700" aria-hidden="true" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ACTIVE VOICE + TOUCH CONTROLS (Stages 1..7) */}
      {stage !== 'IDLE' &&
        stage !== 'VITALS_GUIDANCE' &&
        stage !== 'ASSESSMENT_AND_REPORT' &&
        stage !== 'RESULT_AND_REPORT' && (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-5 sm:p-6">
            <AssistantControls
              isListening={isListening}
              canSpeakInput={effectiveOnline || voiceCapabilities.localOfflineSttAvailable}
              pendingConfirmation={pendingConfirm}
              showSkipOption={stage === 'REG_MOBILE'}
              onStartSpeak={() => void handleStartListeningTurn()}
              onStopSpeak={() => recognitionProvider.stopListening()}
              onRepeatPrompt={() => speakText(currentPrompt)}
              onConfirmPending={() => {
                if (pendingConfirm) commitEvaluatedInput(pendingConfirm);
              }}
              onRetryPending={() => {
                setPendingConfirm(null);
                setErrorBanner(null);
                void handleStartListeningTurn();
              }}
              onCorrectPendingText={(edited) => {
                const reParsed = interpretConversationInput(
                  stage,
                  edited,
                  language,
                  draft.activeFollowUpKey
                );
                if (!reParsed.ambiguous) {
                  commitEvaluatedInput(reParsed);
                } else {
                  setPendingConfirm(reParsed);
                }
              }}
              onSubmitTypedText={handleTypedOrQuickSubmit}
              onSkipOptional={() => {
                const updated = { ...draft, mobileNumber: '' };
                setDraft(updated);
                advanceToStage('CONSENT', updated);
              }}
            />

            {/* Stage-Specific Large Touch Fallback Options */}
            {stage === 'LANGUAGE_CHOICE' && (
              <div className="grid gap-3 sm:grid-cols-3">
                {LANGUAGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => handleSelectLanguageAndBegin(opt.code)}
                    className="kiosk-touch-target rounded-2xl border-2 border-teal-700 bg-teal-50 p-4 text-center hover:bg-teal-100"
                  >
                    <div className="text-xl font-bold text-slate-900">{opt.nativeName}</div>
                    <div className="text-xs font-semibold text-slate-700">{opt.englishName}</div>
                  </button>
                ))}
              </div>
            )}

            {stage === 'SYMPTOM_DISCOVERY' && !pendingConfirm && (
              <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
                {QUICK_SYMPTOMS.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      const label = t.symptomAssessment.categories[cat];
                      commitEvaluatedInput({
                        stage,
                        rawTranscript: label,
                        summaryText: label,
                        extractedCategories: [cat],
                        extractedText: label,
                        ambiguous: false,
                      });
                    }}
                    className="kiosk-touch-target rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-900 hover:border-teal-600 hover:bg-teal-50"
                  >
                    {t.symptomAssessment.categories[cat]}
                  </button>
                ))}
              </div>
            )}

            {stage === 'FOLLOWUP_DURATION' && !pendingConfirm && (
              <div className="flex flex-wrap gap-2.5">
                {DURATIONS.map((dur) => (
                  <button
                    key={dur}
                    type="button"
                    onClick={() =>
                      commitEvaluatedInput({
                        stage,
                        rawTranscript: t.symptomAssessment.durations[dur],
                        summaryText: t.symptomAssessment.durations[dur],
                        extractedDuration: dur,
                        ambiguous: false,
                      })
                    }
                    className="kiosk-touch-target rounded-xl border-2 border-slate-300 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-900 hover:border-teal-600"
                  >
                    {t.symptomAssessment.durations[dur]}
                  </button>
                ))}
              </div>
            )}

            {stage === 'FOLLOWUP_SEVERITY' && !pendingConfirm && (
              <div className="flex flex-wrap gap-2.5">
                {SEVERITIES.map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() =>
                      commitEvaluatedInput({
                        stage,
                        rawTranscript: t.symptomAssessment.severities[sev],
                        summaryText: t.symptomAssessment.severities[sev],
                        extractedSeverity: sev,
                        ambiguous: false,
                      })
                    }
                    className="kiosk-touch-target rounded-xl border-2 border-slate-300 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-900 hover:border-teal-600"
                  >
                    {t.symptomAssessment.severities[sev]}
                  </button>
                ))}
              </div>
            )}

            {stage === 'FOLLOWUP_PROGRESSION' && !pendingConfirm && (
              <div className="flex flex-wrap gap-2.5">
                {PROGRESSIONS.map((prog) => (
                  <button
                    key={prog}
                    type="button"
                    onClick={() =>
                      commitEvaluatedInput({
                        stage,
                        rawTranscript: t.symptomAssessment.progressions[prog],
                        summaryText: t.symptomAssessment.progressions[prog],
                        extractedProgression: prog,
                        ambiguous: false,
                      })
                    }
                    className="kiosk-touch-target rounded-xl border-2 border-slate-300 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-900 hover:border-teal-600"
                  >
                    {t.symptomAssessment.progressions[prog]}
                  </button>
                ))}
              </div>
            )}

            {stage === 'FOLLOWUP_RED_FLAG' && !pendingConfirm && (
              <div className="flex flex-wrap gap-3">
                {(['yes', 'no', 'not_sure'] as const).map((ans) => (
                  <button
                    key={ans}
                    type="button"
                    onClick={() =>
                      commitEvaluatedInput({
                        stage,
                        rawTranscript: t.symptomAssessment.followUpAnswers[ans],
                        summaryText: t.symptomAssessment.followUpAnswers[ans],
                        extractedYesNo: ans,
                        ambiguous: false,
                      })
                    }
                    className="kiosk-touch-target rounded-2xl border-2 border-slate-300 bg-slate-50 px-7 py-3.5 text-base font-bold text-slate-900 hover:border-teal-700 hover:bg-teal-50"
                  >
                    {t.symptomAssessment.followUpAnswers[ans]}
                  </button>
                ))}
              </div>
            )}

            {stage === 'PATIENT_MODE' && (
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => advanceToStage('REG_NAME')}
                  className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl bg-teal-700 px-6 py-4 text-base font-bold text-white hover:bg-teal-800"
                >
                  <UserPlus className="h-5 w-5" aria-hidden="true" />
                  <span>{t.voiceKiosk.newVisitCta}</span>
                </button>
                <button
                  type="button"
                  onClick={() => advanceToStage('RETURNING_LOOKUP')}
                  className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl border-2 border-teal-700 bg-white px-6 py-4 text-base font-bold text-teal-900 hover:bg-teal-50"
                >
                  <UserCheck className="h-5 w-5" aria-hidden="true" />
                  <span>{t.voiceKiosk.returningVisitCta}</span>
                </button>
              </div>
            )}

            {stage === 'RETURNING_LOOKUP' && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={returningQuery}
                    onChange={(e) => setReturningQuery(e.target.value)}
                    placeholder={t.returningPatient.queryHint}
                    className="min-w-[220px] flex-1 rounded-xl border border-slate-300 px-4 py-3 text-base text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSearchReturning(returningQuery)}
                    className="kiosk-touch-target rounded-xl bg-teal-700 px-5 py-3 text-sm font-bold text-white"
                  >
                    {t.returningPatient.searchCta}
                  </button>
                </div>

                {returningMatches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      selectActivePatient(m);
                      advanceToStage('VITALS_GUIDANCE');
                    }}
                    className="flex w-full items-center justify-between rounded-xl border-2 border-teal-300 bg-teal-50 p-4 text-start hover:bg-teal-100"
                  >
                    <div>
                      <div className="text-base font-bold text-slate-900">
                        {m.fullName} ({m.patientCode})
                      </div>
                      <div className="text-xs font-medium text-slate-700">{m.villageLocation}</div>
                    </div>
                    <ArrowRight className="h-5 w-5 text-teal-800" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}

            {stage === 'REG_GENDER' && !pendingConfirm && (
              <div className="flex flex-wrap gap-3">
                {(['female', 'male', 'other'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() =>
                      commitEvaluatedInput({
                        stage,
                        rawTranscript: t.registrationForm.genderOptions[g],
                        summaryText: t.registrationForm.genderOptions[g],
                        extractedGender: g,
                        ambiguous: false,
                      })
                    }
                    className="kiosk-touch-target rounded-2xl border-2 border-slate-300 bg-slate-50 px-6 py-3.5 text-base font-bold text-slate-900 hover:border-teal-700"
                  >
                    {t.registrationForm.genderOptions[g]}
                  </button>
                ))}
              </div>
            )}

            {stage === 'CONSENT' && (
              <div className="space-y-4 rounded-2xl border-2 border-teal-300 bg-teal-50/70 p-4">
                <ul className="space-y-1.5 text-sm font-medium text-slate-800">
                  {t.consent.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>

                <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-teal-300 bg-white p-3.5 text-sm font-bold text-slate-900">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="h-6 w-6 accent-teal-700"
                  />
                  <span>{t.consent.checkboxLabel}</span>
                </label>

                <button
                  type="button"
                  disabled={!consentChecked || savingPatient}
                  onClick={() => void handleConfirmRegistrationAndConsent()}
                  className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl bg-emerald-700 px-6 py-4 text-base font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {savingPatient && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
                  <span>{t.voiceKiosk.consentConfirmCta}</span>
                </button>
              </div>
            )}
          </section>
        )}

      {/* STAGE 8: VOICE-GUIDED HEALTH MEASUREMENTS */}
      {stage === 'VITALS_GUIDANCE' && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          {liveVitalPacket?.is_simulated && <SimulationModeBanner />}

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-xs font-bold text-slate-600">
                {t.vitalMonitoring.cards.heartRateTitle}
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {liveVitalPacket?.heart_rate.value ?? '—'}{' '}
                {liveVitalPacket?.heart_rate.value !== null && liveVitalPacket?.heart_rate.value !== undefined ? 'bpm' : ''}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-xs font-bold text-slate-600">
                {t.vitalMonitoring.cards.spo2Title}
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {liveVitalPacket?.spo2.value ?? '—'}{' '}
                {liveVitalPacket?.spo2.value !== null && liveVitalPacket?.spo2.value !== undefined ? '%' : ''}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-xs font-bold text-slate-600">
                {t.vitalMonitoring.cards.temperatureTitle}
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {liveVitalPacket?.temperature.value ?? '—'}{' '}
                {liveVitalPacket?.temperature.value !== null && liveVitalPacket?.temperature.value !== undefined ? '°C' : ''}
              </div>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <div className="text-xs font-bold text-amber-900">
                {t.vitalMonitoring.cards.bpTitle}
              </div>
              <div className="mt-1 text-sm font-bold text-amber-950">
                {t.vitalMonitoring.cards.bpUnavailableText}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            {!simulatingVitals && (
              <button
                type="button"
                onClick={() => void handleStartSimulatedVitalsCheck()}
                className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl border-2 border-teal-700 bg-white px-5 py-3.5 text-base font-bold text-teal-900 hover:bg-teal-50"
              >
                <Activity className="h-5 w-5" aria-hidden="true" />
                <span>{t.vitalMonitoring.startMonitoringCta}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleFinishVitalsAndGenerateReport()}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl bg-teal-700 px-7 py-4 text-lg font-bold text-white hover:bg-teal-800"
            >
              <span>{t.voiceKiosk.continueToAssessmentCta}</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* STAGE 9: GENERATING REPORT */}
      {stage === 'ASSESSMENT_AND_REPORT' && processingAssessment && (
        <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-slate-200 bg-white p-10 text-center">
          <Loader2 className="h-9 w-9 animate-spin text-teal-700" aria-hidden="true" />
          <p className="text-lg font-bold text-slate-900">{t.voiceKiosk.prompts.generatingReport}</p>
        </div>
      )}

      {/* STAGE 10: PRELIMINARY RESULT, REPORT & CARE GUIDANCE */}
      {stage === 'RESULT_AND_REPORT' && lastScreeningReport && (
        <div className="report-print-root space-y-5">
          <AarogyaRobot
            robotState={robotState}
            promptText={currentPrompt}
            cameraStatus={cameraStatus}
            presenceState={presenceState}
            voiceCapabilities={voiceCapabilities}
            isListening={false}
            isSpeaking={isSpeaking}
            largeText={largeText}
            highContrast={highContrast}
          />

          <ReportActions
            report={lastScreeningReport}
            onBackToDashboard={() => handleEndSessionSafely(false)}
          />

          <ReportDisclaimer
            validationStatus={lastScreeningReport.preliminary_result.rule_validation_status}
          />
          <PreliminaryResultSection result={lastScreeningReport.preliminary_result} />
          <VitalMeasurementsSection vitals={lastScreeningReport.vital_measurements} />
          <HealthcareReviewSection review={lastScreeningReport.healthcare_review} />
          <DoctorCareGuidanceSection guidances={careGuidances} />

          <div className="print-hidden flex justify-end">
            <button
              type="button"
              onClick={() => handleEndSessionSafely(true)}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-6 py-4 text-base font-bold text-white hover:bg-slate-800"
            >
              <LogOut className="h-5 w-5" aria-hidden="true" />
              <span>{t.voiceKiosk.finishSessionCta}</span>
            </button>
          </div>
        </div>
      )}

      {/* Conversation History & Session Reset Footer */}
      {stage !== 'IDLE' && (
        <div className="print-hidden space-y-3">
          <AssistantConversation messages={messages} />
          {stage !== 'RESULT_AND_REPORT' && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => handleEndSessionSafely(false)}
                className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>{t.voiceKiosk.finishSessionCta}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
