import React from 'react';
import { Mic, MicOff, Volume2 } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import {
  MicPermissionState,
  VoiceRecognitionState,
  VoiceSynthesisState,
} from '../../services/voice/voiceTypes';

interface ListeningIndicatorProps {
  recognitionState: VoiceRecognitionState;
  synthesisState: VoiceSynthesisState;
  micPermission: MicPermissionState;
}

export const ListeningIndicator: React.FC<ListeningIndicatorProps> = ({
  recognitionState,
  synthesisState,
  micPermission,
}) => {
  const { t } = useKiosk();

  const isListening = recognitionState === 'listening';
  const isSpeaking = synthesisState === 'speaking';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-bold ${
        isListening
          ? 'border-teal-700 bg-teal-100 text-teal-950'
          : isSpeaking
          ? 'border-sky-600 bg-sky-100 text-sky-950'
          : 'border-slate-200 bg-slate-50 text-slate-800'
      }`}
    >
      <div className="flex items-center gap-2">
        {isListening ? (
          <Mic className="h-5 w-5 animate-pulse text-teal-800" aria-hidden="true" />
        ) : isSpeaking ? (
          <Volume2 className="h-5 w-5 text-sky-800" aria-hidden="true" />
        ) : (
          <MicOff className="h-4 w-4 text-slate-600" aria-hidden="true" />
        )}
        <span>
          {isListening
            ? t.voiceAssistant.listeningLabel
            : isSpeaking
            ? t.voiceAssistant.speakingLabel
            : t.voiceAssistant.idleLabel}
        </span>
      </div>

      <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
        {t.voiceAssistant.micPermissionLabel}:{' '}
        {t.voiceAssistant.permissionStates[micPermission]}
      </span>
    </div>
  );
};
