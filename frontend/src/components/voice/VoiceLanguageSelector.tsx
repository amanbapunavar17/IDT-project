import React from 'react';
import { Globe } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { LANGUAGE_OPTIONS } from '../../i18n/translations';
import { VoiceLocale } from '../../services/voice/voiceTypes';

interface VoiceLanguageSelectorProps {
  targetLocale: VoiceLocale;
  ttsVoiceAvailable: boolean;
  onLanguageChanged?: () => void;
}

export const VoiceLanguageSelector: React.FC<VoiceLanguageSelectorProps> = ({
  targetLocale,
  ttsVoiceAvailable,
  onLanguageChanged,
}) => {
  const { language, setLanguage, t } = useKiosk();

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
      <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
        <Globe className="h-4 w-4 text-teal-700" aria-hidden="true" />
        <span>
          {t.voiceAssistant.localeBadgePrefix}:{' '}
          <span className="font-mono text-teal-900">{targetLocale}</span>
        </span>
        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-800">
          {ttsVoiceAvailable
            ? t.voiceAssistant.languageReadyLabel
            : t.voiceAssistant.languageNoVoiceLabel}
        </span>
      </div>

      <div
        role="group"
        aria-label={t.voiceAssistant.languageSelectorLabel}
        className="flex flex-wrap gap-1.5"
      >
        {LANGUAGE_OPTIONS.map((opt) => {
          const active = language === opt.code;
          return (
            <button
              key={opt.code}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setLanguage(opt.code);
                onLanguageChanged?.();
              }}
              className={`min-h-[40px] rounded-lg border px-3 py-1 text-xs font-bold transition-colors ${
                active
                  ? 'border-teal-800 bg-teal-700 text-white'
                  : 'border-slate-300 bg-slate-50 text-slate-900 hover:border-teal-600'
              }`}
            >
              {opt.nativeName}
            </button>
          );
        })}
      </div>
    </div>
  );
};
