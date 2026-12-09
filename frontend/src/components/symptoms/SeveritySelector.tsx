import React, { useId } from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { SeverityCode } from '../../types/symptoms';

const SEVERITY_OPTIONS: SeverityCode[] = [
  'mild',
  'moderate',
  'severe',
  'very_severe',
  'not_sure',
];

interface SeveritySelectorProps {
  value: SeverityCode | null;
  onChange: (severity: SeverityCode) => void;
  hasError?: boolean;
}

export const SeveritySelector: React.FC<SeveritySelectorProps> = ({
  value,
  onChange,
  hasError = false,
}) => {
  const { t } = useKiosk();
  const baseId = useId();

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-950">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
        <span>{t.symptomAssessment.steps.severitySafetyNote}</span>
      </div>

      <fieldset aria-invalid={hasError ? 'true' : 'false'} className="space-y-3">
        <legend className="text-base font-bold text-slate-900">
          {t.symptomAssessment.steps.severityHint}
        </legend>

        <div className="grid gap-3 sm:grid-cols-2">
          {SEVERITY_OPTIONS.map((option) => {
            const inputId = `${baseId}-${option}`;
            const checked = value === option;
            return (
              <div key={option}>
                <input
                  id={inputId}
                  name="symptom-severity"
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
                  <span>{t.symptomAssessment.severities[option]}</span>
                  {checked && (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
                  )}
                </label>
              </div>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
};
