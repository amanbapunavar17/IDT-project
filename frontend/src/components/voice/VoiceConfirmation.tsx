import React from 'react';
import { Check, Edit3, Keyboard, RotateCcw } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';

interface VoiceConfirmationProps {
  canConfirm: boolean;
  isEditing: boolean;
  onConfirm: () => void;
  onTryAgain: () => void;
  onToggleEdit: () => void;
  onSwitchToManual: () => void;
}

export const VoiceConfirmation: React.FC<VoiceConfirmationProps> = ({
  canConfirm,
  isEditing,
  onConfirm,
  onTryAgain,
  onToggleEdit,
  onSwitchToManual,
}) => {
  const { t } = useKiosk();

  return (
    <div className="flex flex-wrap items-center gap-2.5 pt-1">
      <button
        type="button"
        disabled={!canConfirm}
        onClick={onConfirm}
        className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50"
      >
        <Check className="h-4 w-4" aria-hidden="true" />
        <span>{t.voiceAssistant.confirmCta}</span>
      </button>

      <button
        type="button"
        onClick={onTryAgain}
        className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-slate-100"
      >
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
        <span>{t.voiceAssistant.tryAgainCta}</span>
      </button>

      <button
        type="button"
        aria-pressed={isEditing}
        onClick={onToggleEdit}
        className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-slate-100"
      >
        <Edit3 className="h-4 w-4" aria-hidden="true" />
        <span>{t.voiceAssistant.editTextCta}</span>
      </button>

      <button
        type="button"
        onClick={onSwitchToManual}
        className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border-2 border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
      >
        <Keyboard className="h-4 w-4" aria-hidden="true" />
        <span>{t.voiceAssistant.switchManualCta}</span>
      </button>
    </div>
  );
};
