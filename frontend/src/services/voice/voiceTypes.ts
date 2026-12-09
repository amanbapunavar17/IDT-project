import { LanguageCode } from '../../types/kiosk';
import {
  DurationCode,
  FollowUpAnswer,
  FollowUpQuestionKey,
  ProgressionCode,
  SeverityCode,
  SymptomCategoryCode,
} from '../../types/symptoms';

export type VoiceLocale = 'en-IN' | 'kn-IN' | 'hi-IN';

export type MicPermissionState = 'granted' | 'denied' | 'prompt' | 'unknown';

export type VoiceRecognitionState =
  | 'idle'
  | 'listening'
  | 'recognized_pending_confirm'
  | 'stopped'
  | 'error';

export type VoiceSynthesisState = 'idle' | 'speaking' | 'unavailable' | 'error';

export type VoiceErrorCode =
  | 'UNSUPPORTED_BROWSER'
  | 'PERMISSION_DENIED'
  | 'NO_MICROPHONE'
  | 'LANGUAGE_UNSUPPORTED'
  | 'NETWORK_ERROR'
  | 'OFFLINE_STT_UNAVAILABLE'
  | 'TIMEOUT'
  | 'EMPTY_RESULT'
  | 'USER_CANCELLED'
  | 'TTS_UNAVAILABLE'
  | 'TTS_VOICE_UNAVAILABLE'
  | 'AUTOPLAY_BLOCKED'
  | 'RECOGNITION_FAILED';

export interface LocaleVoiceAvailability {
  locale: VoiceLocale;
  ttsAvailable: boolean;
  voiceName: string | null;
  voiceLang: string | null;
  isLocalVoice: boolean;
}

export interface VoiceCapabilities {
  sttSupported: boolean;
  ttsSupported: boolean;
  sttUsableOnline: boolean;
  backendSttAvailable: boolean;
  backendTtsAvailable: boolean;
  localOfflineSttAvailable: boolean;
  localOfflineTtsAvailable: boolean;
  activeSttProvider?: string;
  activeTtsProvider?: string;
  ttsVoiceAvailable: boolean;
  matchedTtsVoiceName: string | null;
  micPermission: MicPermissionState;
  hasAudioInputDevice: boolean | null;
  targetLocale: VoiceLocale;
  audioActivated: boolean;
  perLocaleTts: Record<VoiceLocale, LocaleVoiceAvailability>;
}

export interface SpeechRecognitionResultPayload {
  transcript: string;
  confidence: number | null;
  locale: VoiceLocale;
  providerName?: string;
}

export interface SpeechRecognitionCallbacks {
  onStart?: () => void;
  onInterimResult?: (transcript: string) => void;
  onResult: (result: SpeechRecognitionResultPayload) => void;
  onError: (code: VoiceErrorCode, message: string) => void;
  onEnd?: () => void;
}

export interface SpeechRecognitionProvider {
  isSupported(): boolean;
  startListening(
    locale: VoiceLocale,
    callbacks: SpeechRecognitionCallbacks,
    timeoutMs?: number
  ): void;
  stopListening(): void;
  cancelListening(): void;
}

export interface SpeechSynthesisCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (code: VoiceErrorCode) => void;
}

export interface SpeechSynthesisProvider {
  isSupported(): boolean;
  hasVoiceForLocale(locale: VoiceLocale): { available: boolean; voiceName: string | null };
  speak(text: string, locale: VoiceLocale, callbacks?: SpeechSynthesisCallbacks): void;
  stop(): void;
}

export type VoiceConsentStatus = 'pending' | 'granted' | 'declined';

export interface VoiceParsedStepProposal {
  step: number;
  selectedCategories?: SymptomCategoryCode[];
  freeText?: string;
  duration?: DurationCode;
  severity?: SeverityCode;
  progression?: ProgressionCode;
  followUpAnswers?: Partial<Record<FollowUpQuestionKey, FollowUpAnswer>>;
  ambiguous: boolean;
}

export function languageToVoiceLocale(language: LanguageCode): VoiceLocale {
  if (language === 'kn') return 'kn-IN';
  if (language === 'hi') return 'hi-IN';
  return 'en-IN';
}
