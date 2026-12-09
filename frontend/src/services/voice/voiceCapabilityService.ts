import { apiRequest } from '../apiClient';
import { LanguageCode } from '../../types/kiosk';
import { kioskAudioActivation } from './audioActivationService';
import {
  LocaleVoiceAvailability,
  MicPermissionState,
  VoiceCapabilities,
  VoiceLocale,
  languageToVoiceLocale,
} from './voiceTypes';

interface BrowserSpeechWindow extends Window {
  SpeechRecognition?: new () => unknown;
  webkitSpeechRecognition?: new () => unknown;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as BrowserSpeechWindow;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function isSpeechSynthesisSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    typeof window.speechSynthesis !== 'undefined' &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

export function isMediaRecorderSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return Boolean(
    typeof MediaRecorder !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}

/**
 * Wait briefly for Chromium/Edge to finish loading voices asynchronously via `voiceschanged`.
 */
export async function waitForSpeechVoices(timeoutMs = 1200): Promise<SpeechSynthesisVoice[]> {
  if (!isSpeechSynthesisSupported() || typeof window.speechSynthesis.getVoices !== 'function') {
    return [];
  }

  const immediate = window.speechSynthesis.getVoices();
  if (Array.isArray(immediate) && immediate.length > 0) {
    return immediate;
  }

  if (typeof window.speechSynthesis.addEventListener !== 'function') {
    return [];
  }

  return await new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.speechSynthesis.removeEventListener?.('voiceschanged', onVoicesChanged);
      window.clearTimeout(timer);
      const loaded = window.speechSynthesis.getVoices();
      resolve(Array.isArray(loaded) ? loaded : []);
    };
    const onVoicesChanged = () => finish();
    const timer = window.setTimeout(finish, timeoutMs);
    window.speechSynthesis.addEventListener('voiceschanged', onVoicesChanged);
  });
}

/**
 * Find an exact-language matching voice without silently substituting one language
 * for another (e.g., never substitute Kannada 'kn-IN' with an English voice).
 */
export function findMatchingSpeechVoice(locale: VoiceLocale): SpeechSynthesisVoice | null {
  if (!isSpeechSynthesisSupported() || typeof window.speechSynthesis.getVoices !== 'function') {
    return null;
  }

  const voices = window.speechSynthesis.getVoices();
  if (!Array.isArray(voices) || voices.length === 0) {
    return null;
  }

  const normalizedTarget = locale.toLowerCase();
  const baseLanguage = normalizedTarget.split('-')[0];

  // Prefer natural/local exact match first
  const exactMatches = voices.filter((v) => v.lang.toLowerCase() === normalizedTarget);
  if (exactMatches.length > 0) {
    const localExact = exactMatches.find((v) => v.localService);
    return localExact ?? exactMatches[0];
  }

  const sameLanguageMatches = voices.filter((v) => {
    const langLower = v.lang.toLowerCase();
    return langLower === baseLanguage || langLower.startsWith(`${baseLanguage}-`);
  });
  if (sameLanguageMatches.length > 0) {
    const localMatch = sameLanguageMatches.find((v) => v.localService);
    return localMatch ?? sameLanguageMatches[0];
  }
  return null;
}

export function inspectAllLocaleVoices(): Record<VoiceLocale, LocaleVoiceAvailability> {
  const locales: VoiceLocale[] = ['kn-IN', 'hi-IN', 'en-IN'];
  const entries = locales.map((locale) => {
    const matched = findMatchingSpeechVoice(locale);
    const info: LocaleVoiceAvailability = {
      locale,
      ttsAvailable: Boolean(matched),
      voiceName: matched?.name ?? null,
      voiceLang: matched?.lang ?? null,
      isLocalVoice: matched?.localService ?? false,
    };
    return [locale, info] as const;
  });
  return Object.fromEntries(entries) as Record<VoiceLocale, LocaleVoiceAvailability>;
}

export async function inspectMicrophonePermission(): Promise<MicPermissionState> {
  try {
    if (
      typeof navigator === 'undefined' ||
      !navigator.permissions ||
      typeof navigator.permissions.query !== 'function'
    ) {
      return 'unknown';
    }
    const status = await navigator.permissions.query({
      name: 'microphone' as PermissionName,
    });
    if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
      return status.state;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function inspectAudioInputAvailability(): Promise<boolean | null> {
  try {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.enumerateDevices !== 'function'
    ) {
      return null;
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    if (!Array.isArray(devices) || devices.length === 0) {
      return null;
    }
    return devices.some((d) => d.kind === 'audioinput');
  } catch {
    return null;
  }
}

export async function requestMicrophoneWarmup(): Promise<{
  granted: boolean;
  errorCode: 'PERMISSION_DENIED' | 'NO_MICROPHONE' | 'UNSUPPORTED_BROWSER' | null;
}> {
  try {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      return { granted: false, errorCode: 'UNSUPPORTED_BROWSER' };
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    stream.getTracks().forEach((track) => track.stop());
    return { granted: true, errorCode: null };
  } catch (err) {
    const domErr = err as { name?: string };
    if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
      return { granted: false, errorCode: 'PERMISSION_DENIED' };
    }
    if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
      return { granted: false, errorCode: 'NO_MICROPHONE' };
    }
    return { granted: false, errorCode: 'UNSUPPORTED_BROWSER' };
  }
}

export interface BackendVoiceStatusProbe {
  onlineSttAvailable: boolean;
  onlineTtsAvailable: boolean;
  onlineGeminiSttAvailable: boolean;
  localOfflineSttAvailable: boolean;
  localOfflineTtsAvailable: boolean;
  activeSttProvider: string;
  activeTtsProvider: string;
}

export async function probeBackendVoiceStatus(): Promise<BackendVoiceStatusProbe> {
  try {
    const res = await apiRequest<{
      status: 'success';
      data: {
        local_offline_stt_available: boolean;
        local_offline_tts_available?: boolean;
        online_gemini_stt_available: boolean;
        online_stt_available?: boolean;
        online_tts_available?: boolean;
        active_stt_provider?: string;
        active_tts_provider?: string;
      };
    }>('/api/voice/status', { method: 'GET', timeoutMs: 2500 });
    return {
      onlineSttAvailable: Boolean(
        res.data?.online_stt_available ?? res.data?.online_gemini_stt_available
      ),
      onlineTtsAvailable: Boolean(res.data?.online_tts_available),
      onlineGeminiSttAvailable: Boolean(res.data?.online_gemini_stt_available),
      localOfflineSttAvailable: Boolean(res.data?.local_offline_stt_available),
      localOfflineTtsAvailable: Boolean(res.data?.local_offline_tts_available),
      activeSttProvider: res.data?.active_stt_provider ?? 'browser_web_speech',
      activeTtsProvider: res.data?.active_tts_provider ?? 'browser_speech_synthesis',
    };
  } catch {
    return {
      onlineSttAvailable: false,
      onlineTtsAvailable: false,
      onlineGeminiSttAvailable: false,
      localOfflineSttAvailable: false,
      localOfflineTtsAvailable: false,
      activeSttProvider: 'browser_web_speech',
      activeTtsProvider: 'browser_speech_synthesis',
    };
  }
}

export async function detectVoiceCapabilities(
  language: LanguageCode,
  effectiveOnline: boolean
): Promise<VoiceCapabilities> {
  const targetLocale = languageToVoiceLocale(language);
  const sttSupported = isSpeechRecognitionSupported();
  const ttsSupported = isSpeechSynthesisSupported();

  if (ttsSupported) {
    await waitForSpeechVoices(400);
  }

  const perLocaleTts = inspectAllLocaleVoices();
  const matchedTarget = perLocaleTts[targetLocale];

  const [micPermission, hasAudioInputDevice, backendStatus] = await Promise.all([
    inspectMicrophonePermission(),
    inspectAudioInputAvailability(),
    effectiveOnline
      ? probeBackendVoiceStatus()
      : Promise.resolve<BackendVoiceStatusProbe>({
          onlineSttAvailable: false,
          onlineTtsAvailable: false,
          onlineGeminiSttAvailable: false,
          localOfflineSttAvailable: false,
          localOfflineTtsAvailable: false,
          activeSttProvider: 'none_offline',
          activeTtsProvider: 'browser_speech_synthesis',
        }),
  ]);

  const backendSttAvailable =
    effectiveOnline && backendStatus.onlineSttAvailable && isMediaRecorderSupported();
  const backendTtsAvailable = effectiveOnline && backendStatus.onlineTtsAvailable;

  // Browser Web Speech Recognition relies on vendor cloud servers unless offline STT exists.
  const sttUsableOnline =
    effectiveOnline &&
    (sttSupported || backendSttAvailable) &&
    micPermission !== 'denied' &&
    hasAudioInputDevice !== false;

  const matchedVoiceLabel =
    matchedTarget.voiceName ??
    (backendTtsAvailable ? `${backendStatus.activeTtsProvider}:${targetLocale}` : null);

  return {
    sttSupported,
    ttsSupported,
    sttUsableOnline,
    backendSttAvailable,
    backendTtsAvailable,
    localOfflineSttAvailable: backendStatus.localOfflineSttAvailable,
    localOfflineTtsAvailable: backendStatus.localOfflineTtsAvailable,
    activeSttProvider: backendStatus.activeSttProvider,
    activeTtsProvider: matchedTarget.ttsAvailable
      ? 'browser_speech_synthesis'
      : backendTtsAvailable
        ? backendStatus.activeTtsProvider
        : 'none',
    ttsVoiceAvailable: matchedTarget.ttsAvailable || backendTtsAvailable,
    matchedTtsVoiceName: matchedVoiceLabel,
    micPermission,
    hasAudioInputDevice,
    targetLocale,
    audioActivated: kioskAudioActivation.isActivated(),
    perLocaleTts,
  };
}
