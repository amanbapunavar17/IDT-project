import React from 'react';
import { Volume2 } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { PendingConfirmationDraft } from '../../services/conversation/conversationTypes';

interface RobotSpeechBubbleProps {
  promptText: string;
  interimTranscript?: string;
  pendingConfirmation?: PendingConfirmationDraft | null;
  largeText?: boolean;
  highContrast?: boolean;
  isSpeaking?: boolean;
}

export const RobotSpeechBubble: React.FC<RobotSpeechBubbleProps> = ({
  promptText,
  interimTranscript = '',
  pendingConfirmation = null,
  largeText = false,
  highContrast = false,
  isSpeaking = false,
}) => {
  const { t } = useKiosk();

  return (
    <div
      aria-live="polite"
      className={`rounded-3xl border-2 p-5 shadow-sm transition-colors sm:p-6 ${
        highContrast
          ? 'border-slate-900 bg-white text-slate-950'
          : 'border-teal-200 bg-white text-slate-900'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-xs font-bold tracking-wide text-teal-800 uppercase">
        <span>{t.voiceKiosk.robotName}</span>
        {isSpeaking && (
          <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 px-2.5 py-0.5 text-teal-900">
            <Volume2 className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
            <span>{t.voiceKiosk.speakingLabel}</span>
          </span>
        )}
      </div>

      <p
        className={`mt-2 font-bold leading-snug ${
          largeText ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
        }`}
      >
        {promptText}
      </p>

      {interimTranscript && (
        <p className="mt-3 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-base font-semibold text-teal-950">
          “{interimTranscript}...”
        </p>
      )}

      {pendingConfirmation && (
        <div className="mt-4 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-amber-950">
          <div className="text-xs font-bold uppercase tracking-wide">
            {t.voiceKiosk.prompts.confirmHeardPrefix}
          </div>
          <p className={`mt-1 font-bold ${largeText ? 'text-xl' : 'text-lg'}`}>
            {pendingConfirmation.summaryText}
          </p>
          {pendingConfirmation.rawTranscript !== pendingConfirmation.summaryText && (
            <p className="mt-1 text-xs font-medium text-amber-900">
              “{pendingConfirmation.rawTranscript}”
            </p>
          )}
        </div>
      )}
    </div>
  );
};
