import React from 'react';
import { AlertTriangle, Keyboard } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { VoiceErrorCode } from '../../services/voice/voiceTypes';

interface VoiceFallbackNoticeProps {
  errorCode: VoiceErrorCode | null;
  customMessage?: string | null;
  onSwitchToManual: () => void;
}

export const VoiceFallbackNotice: React.FC<VoiceFallbackNoticeProps> = ({
  errorCode,
  customMessage,
  onSwitchToManual,
}) => {
  const { t } = useKiosk();

  const message =
    customMessage ?? (errorCode ? t.voiceAssistant.errors[errorCode] : null);
  if (!message) return null;

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-amber-400 bg-amber-50 p-3.5 text-sm font-semibold text-amber-950"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
        <span>{message}</span>
      </div>

      <button
        type="button"
        onClick={onSwitchToManual}
        className="kiosk-touch-target inline-flex items-center gap-1.5 rounded-xl border border-amber-700 bg-white px-3.5 py-2 text-xs font-bold text-amber-950 hover:bg-amber-100"
      >
        <Keyboard className="h-4 w-4" aria-hidden="true" />
        <span>{t.voiceAssistant.switchManualCta}</span>
      </button>
    </div>
  );
};
