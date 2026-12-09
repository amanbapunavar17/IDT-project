import React from 'react';
import { Contrast, Type, Volume2, VolumeX } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';

interface AssistantAccessibilityProps {
  largeText: boolean;
  onToggleLargeText: () => void;
  highContrast: boolean;
  onToggleHighContrast: () => void;
  audioMuted: boolean;
  onToggleMute: () => void;
  autoplayBlocked: boolean;
  onRecoverAudio: () => void;
}

export const AssistantAccessibility: React.FC<AssistantAccessibilityProps> = ({
  largeText,
  onToggleLargeText,
  highContrast,
  onToggleHighContrast,
  audioMuted,
  onToggleMute,
  autoplayBlocked,
  onRecoverAudio,
}) => {
  const { t } = useKiosk();

  return (
    <div className="flex flex-wrap items-center gap-2">
      {autoplayBlocked && (
        <button
          type="button"
          onClick={onRecoverAudio}
          className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border-2 border-amber-500 bg-amber-100 px-3.5 py-2 text-sm font-bold text-amber-950 hover:bg-amber-200"
        >
          <Volume2 className="h-4 w-4" aria-hidden="true" />
          <span>{t.voiceKiosk.enableAudioRecoveryCta}</span>
        </button>
      )}

      <button
        type="button"
        onClick={onToggleLargeText}
        aria-pressed={largeText}
        className={`kiosk-touch-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold sm:text-sm ${
          largeText
            ? 'border-teal-800 bg-teal-700 text-white'
            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
        }`}
      >
        <Type className="h-4 w-4" aria-hidden="true" />
        <span>{t.voiceKiosk.textSizeLargeCta}</span>
      </button>

      <button
        type="button"
        onClick={onToggleHighContrast}
        aria-pressed={highContrast}
        className={`kiosk-touch-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold sm:text-sm ${
          highContrast
            ? 'border-slate-950 bg-slate-950 text-white'
            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
        }`}
      >
        <Contrast className="h-4 w-4" aria-hidden="true" />
        <span>{t.voiceKiosk.highContrastCta}</span>
      </button>

      <button
        type="button"
        onClick={onToggleMute}
        aria-pressed={audioMuted}
        className={`kiosk-touch-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold sm:text-sm ${
          audioMuted
            ? 'border-amber-700 bg-amber-100 text-amber-950'
            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
        }`}
      >
        {audioMuted ? (
          <VolumeX className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Volume2 className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{audioMuted ? t.voiceKiosk.unmuteAudioCta : t.voiceKiosk.muteAudioCta}</span>
      </button>
    </div>
  );
};
