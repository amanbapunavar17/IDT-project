import React, { useId } from 'react';
import { Check, Info } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { SymptomCategoryCode } from '../../types/symptoms';

export const ORDERED_SYMPTOM_CATEGORIES: SymptomCategoryCode[] = [
  'fever',
  'cough',
  'difficulty_breathing',
  'headache',
  'chest_discomfort',
  'stomach_pain',
  'vomiting',
  'dizziness',
  'weakness',
  'body_pain',
  'other',
];

interface SymptomCategorySelectorProps {
  selectedCategories: SymptomCategoryCode[];
  onToggleCategory: (category: SymptomCategoryCode) => void;
  freeTextDescription: string;
  onFreeTextChange: (value: string) => void;
  hasError?: boolean;
}

export const SymptomCategorySelector: React.FC<SymptomCategorySelectorProps> = ({
  selectedCategories,
  onToggleCategory,
  freeTextDescription,
  onFreeTextChange,
  hasError = false,
}) => {
  const { t } = useKiosk();
  const baseId = useId();
  const textId = `${baseId}-notes`;
  const hintId = `${baseId}-notes-hint`;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2.5 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm font-medium text-sky-950">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" aria-hidden="true" />
        <span>{t.symptomAssessment.steps.symptomsCoverageNote}</span>
      </div>

      <fieldset aria-invalid={hasError ? 'true' : 'false'} className="space-y-3">
        <legend className="text-base font-bold text-slate-900">
          {t.symptomAssessment.steps.symptomsHint}
        </legend>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ORDERED_SYMPTOM_CATEGORIES.map((category) => {
            const inputId = `${baseId}-${category}`;
            const checked = selectedCategories.includes(category);
            return (
              <div key={category}>
                <input
                  id={inputId}
                  name="symptom-categories"
                  type="checkbox"
                  value={category}
                  checked={checked}
                  onChange={() => onToggleCategory(category)}
                  className="peer sr-only"
                />
                <label
                  htmlFor={inputId}
                  className={`kiosk-touch-target flex min-h-[56px] cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-base font-semibold transition-colors peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-700 ${
                    checked
                      ? 'border-teal-800 bg-teal-50 text-teal-950 shadow-xs'
                      : 'border-slate-300 bg-white text-slate-900 hover:border-teal-600 hover:bg-slate-50'
                  }`}
                >
                  <span>{t.symptomAssessment.categories[category]}</span>
                  <span
                    aria-hidden="true"
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${
                      checked
                        ? 'border-teal-800 bg-teal-700 text-white'
                        : 'border-slate-400 bg-white text-transparent'
                    }`}
                  >
                    <Check className="h-4 w-4" />
                  </span>
                </label>
              </div>
            );
          })}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor={textId} className="block text-base font-bold text-slate-900">
          {t.symptomAssessment.steps.freeTextLabel}{' '}
          <span className="text-sm font-normal text-slate-600">
            ({t.common.optionalMarker})
          </span>
        </label>
        <p id={hintId} className="text-sm text-slate-600">
          {t.symptomAssessment.steps.freeTextHint}
        </p>
        <textarea
          id={textId}
          name="free_text_description"
          rows={3}
          maxLength={1000}
          aria-describedby={hintId}
          value={freeTextDescription}
          onChange={(e) => onFreeTextChange(e.target.value)}
          className="w-full resize-y rounded-2xl border-2 border-slate-400 bg-white px-4 py-3 text-base text-slate-900 focus:border-teal-700 focus:outline-none"
        />
      </div>
    </div>
  );
};
