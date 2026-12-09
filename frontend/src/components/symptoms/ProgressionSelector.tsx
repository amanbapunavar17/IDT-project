import React, { useId } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { ProgressionCode } from '../../types/symptoms';

const PROGRESSION_OPTIONS: ProgressionCode[] = [
  'getting_better',
  'staying_same',
  'getting_worse',
  'comes_and_goes',
  'not_sure',
];

interface ProgressionSelectorProps {
  value: ProgressionCode | null;
  onChange: (progression: ProgressionCode) => void;
  hasError?: boolean;
}

export const ProgressionSelector: React.FC<ProgressionSelectorProps> = ({
  value,
  onChange,
  hasError = false,
}) => {
  const { t } = useKiosk();
  const baseId = useId();

  return (
    <fieldset aria-invalid={hasError ? 'true' : 'false'} className="space-y-3">
      <legend className="text-base font-bold text-slate-900">
        {t.symptomAssessment.steps.progressionHint}
      </legend>

      <div className="grid gap-3 sm:grid-cols-2">
        {PROGRESSION_OPTIONS.map((option) => {
          const inputId = `${baseId}-${option}`;
          const checked = value === option;
          return (
            <div key={option}>
              <input
                id={inputId}
                name="symptom-progression"
                type="radio"
                value={option}
                checked={checked}
                onChange={() => onChange(option)}
                className="peer sr-only"
              />
              <label
                htmlFor={inputId}
                className={`kiosk-touch-target flex min-h-[56px] cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3.5 text-base font-semibold transition-colors peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-700 ${
                  checked
                    ? 'border-teal-800 bg-teal-50 text-teal-950 shadow-xs'
                    : 'border-slate-300 bg-white text-slate-900 hover:border-teal-600 hover:bg-slate-50'
                }`}
              >
                <span>{t.symptomAssessment.progressions[option]}</span>
                {checked && (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
                )}
              </label>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
};
