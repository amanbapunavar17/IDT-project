import React, { useId } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { DurationCode } from '../../types/symptoms';

const DURATION_OPTIONS: DurationCode[] = [
  'today',
  '1_2_days',
  '3_7_days',
  'more_than_week',
  'more_than_month',
  'not_sure',
];

interface DurationSelectorProps {
  value: DurationCode | null;
  onChange: (duration: DurationCode) => void;
  hasError?: boolean;
}

export const DurationSelector: React.FC<DurationSelectorProps> = ({
  value,
  onChange,
  hasError = false,
}) => {
  const { t } = useKiosk();
  const baseId = useId();

  return (
    <fieldset aria-invalid={hasError ? 'true' : 'false'} className="space-y-3">
      <legend className="text-base font-bold text-slate-900">
        {t.symptomAssessment.steps.durationHint}
      </legend>

      <div className="grid gap-3 sm:grid-cols-2">
        {DURATION_OPTIONS.map((option) => {
          const inputId = `${baseId}-${option}`;
          const checked = value === option;
          return (
            <div key={option}>
              <input
                id={inputId}
                name="symptom-duration"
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
                <span>{t.symptomAssessment.durations[option]}</span>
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
