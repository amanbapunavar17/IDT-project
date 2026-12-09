import { apiRequest } from '../apiClient';
import { isMediaRecorderSupported } from './voiceCapabilityService';
import {
  SpeechRecognitionCallbacks,
  SpeechRecognitionProvider,
  VoiceErrorCode,
  VoiceLocale,
} from './voiceTypes';

interface BrowserSpeechRecognitionAlternative {
  transcript?: string;
  confidence?: number;
}

interface BrowserSpeechRecognitionResultItem extends ArrayLike<BrowserSpeechRecognitionAlternative> {
  isFinal?: boolean;
}

interface BrowserSpeechRecognitionResultEvent {
  results?: ArrayLike<BrowserSpeechRecognitionResultItem>;
}

interface BrowserSpeechRecognitionErrorEvent {
  error?: string;
  message?: string;
}

interface BrowserSpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: BrowserSpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognitionInstance;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function mapRecognitionError(rawError: string | undefined): VoiceErrorCode {
  switch ((rawError ?? '').toLowerCase()) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'PERMISSION_DENIED';
    case 'audio-capture':
      return 'NO_MICROPHONE';
    case 'language-not-supported':
      return 'LANGUAGE_UNSUPPORTED';
    case 'network':
      return 'NETWORK_ERROR';
    case 'no-speech':
      return 'EMPTY_RESULT';
    case 'aborted':
      return 'USER_CANCELLED';
    default:
      return 'RECOGNITION_FAILED';
  }
}

export class BrowserSpeechRecognitionProvider implements SpeechRecognitionProvider {
  private activeInstance: BrowserSpeechRecognitionInstance | null = null;
  private timeoutId: number | null = null;
  private settled = false;
  private cancelledByUser = false;
  private lastInterim = '';

  isSupported(): boolean {
    return getSpeechRecognitionConstructor() !== null;
  }

  private clearTimer(): void {
    if (this.timeoutId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
  }

  private scheduleSilenceTimeout(
    instance: BrowserSpeechRecognitionInstance,
    callbacks: SpeechRecognitionCallbacks,
    timeoutMs: number
  ): void {
    this.clearTimer();
    if (typeof window === 'undefined') return;
    this.timeoutId = window.setTimeout(() => {
      if (this.settled) return;
      if (this.lastInterim.trim()) {
        this.settled = true;
        this.activeInstance = null;
        const captured = this.lastInterim.trim();
        try {
          instance.stop();
        } catch {
          // Ignore stop cleanup error
        }
        callbacks.onResult({
          transcript: captured,
          confidence: null,
          locale: (instance.lang as VoiceLocale) || 'en-IN',
          providerName: 'browser_web_speech',
        });
        return;
      }
      this.settled = true;
      try {
        instance.abort();
      } catch {
        // Ignore abort cleanup error
      }
      this.activeInstance = null;
      callbacks.onError('TIMEOUT', 'Speech recognition timed out without a response.');
    }, timeoutMs);
  }

  startListening(
    locale: VoiceLocale,
    callbacks: SpeechRecognitionCallbacks,
    timeoutMs = 12000
  ): void {
    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      callbacks.onError('UNSUPPORTED_BROWSER', 'Browser speech recognition is unavailable.');
      return;
    }

    this.cancelListening();
    this.settled = false;
    this.cancelledByUser = false;
    this.lastInterim = '';

    let instance: BrowserSpeechRecognitionInstance;
    try {
      instance = new Ctor();
    } catch {
      callbacks.onError('UNSUPPORTED_BROWSER', 'Unable to initialize speech recognition.');
      return;
    }

    this.activeInstance = instance;
    instance.lang = locale;
    instance.continuous = false;
    instance.interimResults = true;
    instance.maxAlternatives = 2;

    this.scheduleSilenceTimeout(instance, callbacks, timeoutMs);

    instance.onstart = () => {
      callbacks.onStart?.();
    };

    instance.onresult = (event) => {
      if (this.settled) return;

      const results = event.results;
      if (!results || results.length === 0) return;

      let combinedFinal = '';
      let combinedInterim = '';
      let topConfidence: number | null = null;
      let anyFinal = false;

      for (let i = 0; i < results.length; i += 1) {
        const list = results[i];
        const alt = list?.[0];
        const text = (alt?.transcript ?? '').trim();
        if (!text) continue;

        const isFinal = Boolean(list.isFinal ?? results.length === 1);

        if (isFinal) {
          anyFinal = true;
          combinedFinal = `${combinedFinal} ${text}`.trim();
          if (typeof alt?.confidence === 'number') {
            topConfidence = alt.confidence;
          }
        } else {
          combinedInterim = `${combinedInterim} ${text}`.trim();
        }
      }

      if (!anyFinal && combinedInterim) {
        this.lastInterim = combinedInterim;
        callbacks.onInterimResult?.(combinedInterim);
        this.scheduleSilenceTimeout(instance, callbacks, Math.min(timeoutMs, 6500));
        return;
      }

      const finalText = combinedFinal || this.lastInterim.trim();
      this.clearTimer();
      this.settled = true;
      this.activeInstance = null;

      if (!finalText) {
        callbacks.onError('EMPTY_RESULT', 'No speech was recognized.');
        return;
      }

      callbacks.onResult({
        transcript: finalText,
        confidence: topConfidence,
        locale,
        providerName: 'browser_web_speech',
      });
    };

    instance.onerror = (event) => {
      if (this.settled) return;
      this.clearTimer();
      this.settled = true;
      this.activeInstance = null;

      const mapped = this.cancelledByUser
        ? 'USER_CANCELLED'
        : mapRecognitionError(event.error);
      callbacks.onError(mapped, event.message ?? event.error ?? 'Speech recognition error');
    };

    instance.onend = () => {
      this.clearTimer();
      const wasSettled = this.settled;
      const wasCancelled = this.cancelledByUser;
      const fallbackInterim = this.lastInterim.trim();
      this.activeInstance = null;
      callbacks.onEnd?.();
      if (!wasSettled) {
        this.settled = true;
        if (wasCancelled) {
          callbacks.onError('USER_CANCELLED', 'Listening cancelled.');
        } else if (fallbackInterim) {
          callbacks.onResult({
            transcript: fallbackInterim,
            confidence: null,
            locale,
            providerName: 'browser_web_speech',
          });
        } else {
          callbacks.onError('EMPTY_RESULT', 'No speech was recognized.');
        }
      }
    };

    try {
      instance.start();
    } catch {
      this.clearTimer();
      this.settled = true;
      this.activeInstance = null;
      callbacks.onError('RECOGNITION_FAILED', 'Unable to start speech recognition.');
    }
  }

  stopListening(): void {
    this.clearTimer();
    if (this.activeInstance) {
      try {
        this.activeInstance.stop();
      } catch {
        // Ignore stop cleanup error
      }
    }
  }

  cancelListening(): void {
    this.clearTimer();
    if (this.activeInstance) {
      this.cancelledByUser = true;
      try {
        this.activeInstance.abort();
      } catch {
        // Ignore abort cleanup error
      }
      this.activeInstance = null;
    }
  }
}

function encodeWav16kMono(chunks: Float32Array[], sourceSampleRate: number): Blob {
  const targetRate = 16000;
  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  let samples = merged;
  if (sourceSampleRate > targetRate && sourceSampleRate !== targetRate) {
    const ratio = sourceSampleRate / targetRate;
    const outLen = Math.max(1, Math.floor(merged.length / ratio));
    const downsampled = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(merged.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      const count = Math.max(1, end - start);
      for (let j = start; j < end; j++) {
        sum += merged[j];
      }
      downsampled[i] = sum / count;
    }
    samples = downsampled;
  }

  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeString = (pos: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(pos + i, s.charCodeAt(i));
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let idx = 44;
  for (let i = 0; i < samples.length; i++, idx += 2) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(idx, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Online backend fallback recognition provider using 16kHz PCM WAV capture (with MediaRecorder fallback)
 * + `/api/voice/transcribe`. Never claims offline capability and clears audio stream tracks immediately.
 */
export class BackendAudioTranscriptionProvider implements SpeechRecognitionProvider {
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private pcmChunks: Float32Array[] = [];
  private wavCallbacks: SpeechRecognitionCallbacks | null = null;
  private wavLocale: VoiceLocale = 'en-IN';
  private timerId: number | null = null;
  private cancelled = false;
  private backendAvailable = false;

  setBackendAvailable(available: boolean): void {
    this.backendAvailable = available;
  }

  isSupported(): boolean {
    const hasAudioCtx =
      typeof window !== 'undefined' &&
      Boolean(
        window.AudioContext ||
          (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      );
    return (
      this.backendAvailable &&
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      (hasAudioCtx || isMediaRecorderSupported())
    );
  }

  private cleanupStream(): void {
    if (this.timerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (this.processorNode) {
      try {
        this.processorNode.disconnect();
      } catch {
        // Ignore cleanup disconnect error
      }
      this.processorNode.onaudioprocess = null;
      this.processorNode = null;
    }
    if (this.audioCtx) {
      try {
        void this.audioCtx.close();
      } catch {
        // Ignore audio context close error
      }
      this.audioCtx = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.recorder = null;
    this.pcmChunks = [];
    this.wavCallbacks = null;
  }

  private uploadAudioBlob(
    blob: Blob,
    mime: 'audio/wav' | 'audio/webm' | 'audio/ogg',
    locale: VoiceLocale,
    callbacks: SpeechRecognitionCallbacks
  ): void {
    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const rawDataUrl = String(reader.result ?? '');
        const base64 = rawDataUrl.includes(',') ? rawDataUrl.split(',')[1] : rawDataUrl;
        const res = await apiRequest<{
          status: 'success';
          data: {
            transcript: string;
            locale: VoiceLocale;
            provider?: string;
            status: string;
          };
        }>('/api/voice/transcribe', {
          method: 'POST',
          timeoutMs: 12000,
          body: JSON.stringify({
            audio_base64: base64,
            mime_type: mime,
            locale,
            offline_mode: false,
          }),
        });
        if (res.data.status === 'completed' && res.data.transcript.trim()) {
          callbacks.onResult({
            transcript: res.data.transcript.trim(),
            confidence: null,
            locale,
            providerName: res.data.provider ?? 'backend_stt',
          });
        } else if (res.data.status === 'empty') {
          callbacks.onError('EMPTY_RESULT', 'No intelligible speech recognized.');
        } else {
          callbacks.onError('LANGUAGE_UNSUPPORTED', 'Speech recognition unavailable for language.');
        }
      } catch {
        callbacks.onError('NETWORK_ERROR', 'Speech transcription request failed.');
      }
    };
    reader.readAsDataURL(blob);
  }

  private finalizeWavRecording(): void {
    if (!this.audioCtx || !this.wavCallbacks) {
      this.cleanupStream();
      return;
    }
    const callbacks = this.wavCallbacks;
    const locale = this.wavLocale;
    const sampleRate = this.audioCtx.sampleRate || 48000;
    const chunks = this.pcmChunks.slice();
    const wasCancelled = this.cancelled;
    this.cleanupStream();
    callbacks.onEnd?.();
    if (wasCancelled) {
      callbacks.onError('USER_CANCELLED', 'Listening cancelled.');
      return;
    }
    if (chunks.length === 0) {
      callbacks.onError('EMPTY_RESULT', 'No audio recorded.');
      return;
    }
    const wavBlob = encodeWav16kMono(chunks, sampleRate);
    this.uploadAudioBlob(wavBlob, 'audio/wav', locale, callbacks);
  }

  startListening(
    locale: VoiceLocale,
    callbacks: SpeechRecognitionCallbacks,
    timeoutMs = 7000
  ): void {
    if (!this.isSupported()) {
      callbacks.onError('UNSUPPORTED_BROWSER', 'Online backend speech transcription is unavailable.');
      return;
    }

    this.cancelListening();
    this.cancelled = false;

    void navigator.mediaDevices
      .getUserMedia({ audio: true, video: false })
      .then((stream) => {
        if (this.cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        this.stream = stream;

        const AudioCtxCtor =
          typeof window !== 'undefined'
            ? window.AudioContext ||
              (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
            : undefined;

        if (AudioCtxCtor) {
          const ctx = new AudioCtxCtor();
          const source = ctx.createMediaStreamSource(stream);
          const processor = ctx.createScriptProcessor(4096, 1, 1);
          this.audioCtx = ctx;
          this.processorNode = processor;
          this.pcmChunks = [];
          this.wavCallbacks = callbacks;
          this.wavLocale = locale;

          processor.onaudioprocess = (ev) => {
            if (this.cancelled) return;
            const input = ev.inputBuffer.getChannelData(0);
            this.pcmChunks.push(new Float32Array(input));
          };
          source.connect(processor);
          processor.connect(ctx.destination);
          callbacks.onStart?.();
          this.timerId = window.setTimeout(() => {
            this.finalizeWavRecording();
          }, Math.min(timeoutMs, 8000));
          return;
        }

        const mime: 'audio/ogg' | 'audio/webm' = MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
          ? 'audio/ogg'
          : 'audio/webm';
        const recorder = new MediaRecorder(stream, { mimeType: mime });
        this.recorder = recorder;
        const chunks: Blob[] = [];

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        recorder.onstop = () => {
          const stoppedCancelled = this.cancelled;
          this.cleanupStream();
          callbacks.onEnd?.();
          if (stoppedCancelled) {
            callbacks.onError('USER_CANCELLED', 'Listening cancelled.');
            return;
          }
          if (chunks.length === 0) {
            callbacks.onError('EMPTY_RESULT', 'No audio recorded.');
            return;
          }
          const blob = new Blob(chunks, { type: mime });
          this.uploadAudioBlob(blob, mime, locale, callbacks);
        };

        recorder.start();
        callbacks.onStart?.();
        this.timerId = window.setTimeout(() => {
          if (this.recorder && this.recorder.state === 'recording') {
            this.recorder.stop();
          }
        }, Math.min(timeoutMs, 8000));
      })
      .catch((err) => {
        this.cleanupStream();
        const name = (err as { name?: string })?.name ?? '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          callbacks.onError('PERMISSION_DENIED', 'Microphone permission denied.');
        } else if (name === 'NotFoundError') {
          callbacks.onError('NO_MICROPHONE', 'No microphone found.');
        } else {
          callbacks.onError('RECOGNITION_FAILED', 'Unable to capture microphone audio.');
        }
      });
  }

  stopListening(): void {
    if (this.audioCtx) {
      this.finalizeWavRecording();
      return;
    }
    if (this.recorder && this.recorder.state === 'recording') {
      try {
        this.recorder.stop();
      } catch {
        this.cleanupStream();
      }
    }
  }

  cancelListening(): void {
    this.cancelled = true;
    if (this.audioCtx) {
      this.cleanupStream();
      return;
    }
    if (this.recorder && this.recorder.state === 'recording') {
      try {
        this.recorder.stop();
      } catch {
        this.cleanupStream();
      }
    } else {
      this.cleanupStream();
    }
  }
}

/**
 * Provider coordinator: prefers Browser Web Speech API for low latency,
 * falling back cleanly to Backend Gemini Audio Transcription if enabled online
 * and Browser Web Speech fails with UNSUPPORTED_BROWSER / LANGUAGE_UNSUPPORTED.
 */
export class CoordinatedSpeechRecognitionProvider implements SpeechRecognitionProvider {
  private browser = new BrowserSpeechRecognitionProvider();
  private backend = new BackendAudioTranscriptionProvider();
  private activeMode: 'browser' | 'backend' | null = null;
  private lastTranscriptText = '';
  private lastTranscriptTimestamp = 0;

  setBackendSttAvailable(available: boolean): void {
    this.backend.setBackendAvailable(available);
  }

  isSupported(): boolean {
    return this.browser.isSupported() || this.backend.isSupported();
  }

  private wrapDedupe(callbacks: SpeechRecognitionCallbacks): SpeechRecognitionCallbacks {
    return {
      ...callbacks,
      onResult: (res) => {
        const clean = res.transcript.trim();
        const now = Date.now();
        if (
          clean &&
          clean.toLowerCase() === this.lastTranscriptText &&
          now - this.lastTranscriptTimestamp < 1200
        ) {
          return;
        }
        this.lastTranscriptText = clean.toLowerCase();
        this.lastTranscriptTimestamp = now;
        callbacks.onResult({ ...res, transcript: clean });
      },
    };
  }

  startListening(
    locale: VoiceLocale,
    callbacks: SpeechRecognitionCallbacks,
    timeoutMs = 12000
  ): void {
    this.cancelListening();
    const dedupedCallbacks = this.wrapDedupe(callbacks);
    if (this.browser.isSupported()) {
      this.activeMode = 'browser';
      this.browser.startListening(
        locale,
        {
          onStart: dedupedCallbacks.onStart,
          onInterimResult: dedupedCallbacks.onInterimResult,
          onResult: dedupedCallbacks.onResult,
          onEnd: dedupedCallbacks.onEnd,
          onError: (code, msg) => {
            if (
              (code === 'LANGUAGE_UNSUPPORTED' ||
                code === 'UNSUPPORTED_BROWSER' ||
                code === 'NETWORK_ERROR') &&
              this.backend.isSupported()
            ) {
              this.activeMode = 'backend';
              this.backend.startListening(locale, dedupedCallbacks, timeoutMs);
              return;
            }
            dedupedCallbacks.onError(code, msg);
          },
        },
        timeoutMs
      );
      return;
    }

    if (this.backend.isSupported()) {
      this.activeMode = 'backend';
      this.backend.startListening(locale, dedupedCallbacks, timeoutMs);
      return;
    }

    dedupedCallbacks.onError('UNSUPPORTED_BROWSER', 'No speech recognition provider is available.');
  }

  stopListening(): void {
    if (this.activeMode === 'backend') {
      this.backend.stopListening();
    } else {
      this.browser.stopListening();
    }
  }

  cancelListening(): void {
    this.browser.cancelListening();
    this.backend.cancelListening();
    this.activeMode = null;
  }
}

export const defaultSpeechRecognitionProvider: SpeechRecognitionProvider =
  new BrowserSpeechRecognitionProvider();

export const coordinatedSpeechRecognitionProvider = new CoordinatedSpeechRecognitionProvider();
