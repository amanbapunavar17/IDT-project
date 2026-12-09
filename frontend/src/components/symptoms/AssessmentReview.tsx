import React from 'react';
import { Edit3 } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import {
  DurationCode,
  FollowUpAnswer,
  FollowUpQuestionKey,
  ProgressionCode,
  SeverityCode,
  SymptomCategoryCode,
} from '../../types/symptoms';

interface AssessmentReviewProps {
  selectedCategories: SymptomCategoryCode[];
  freeTextDescription: string;
  duration: DurationCode;
  severity: SeverityCode;
  progression: ProgressionCode;
  additionalAnswers: Partial<Record<FollowUpQuestionKey, FollowUpAnswer>>;
  relevantQuestions: FollowUpQuestionKey[];
  onEditStep: (stepNumber: number) => void;
}

export const AssessmentReview: React.FC<AssessmentReviewProps> = ({
  selectedCategories,
  freeTextDescription,
  duration,
  severity,
  progression,
  additionalAnswers,
  relevantQuestions,
  onEditStep,
}) => {
  const { t } = useKiosk();

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-600 uppercase">
              {t.symptomAssessment.resultSections.reportedSymptoms}
            </h3>
            <p className="mt-1 text-base font-bold text-slate-900">
              {selectedCategories.map((c) => t.symptomAssessment.categories[c]).join(', ')}
            </p>
            {freeTextDescription.trim() && (
              <p className="mt-2 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-800">
                <span className="font-semibold">
                  {t.symptomAssessment.resultSections.freeTextNote}:{' '}
                </span>
                {freeTextDescription.trim()}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onEditStep(2)}
            aria-label={`${t.symptomAssessment.editCta} ${t.symptomAssessment.resultSections.reportedSymptoms}`}
            className="kiosk-touch-target inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100"
          >
            <Edit3 className="h-4 w-4" aria-hidden="true" />
            <span>{t.symptomAssessment.editCta}</span>
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex items-start justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div>
            <div className="text-xs font-bold text-slate-600 uppercase">
              {t.symptomAssessment.resultSections.duration}
            </div>
            <div className="mt-1 text-base font-bold text-slate-900">
              {t.symptomAssessment.durations[duration]}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onEditStep(3)}
            aria-label={`${t.symptomAssessment.editCta} ${t.symptomAssessment.resultSections.duration}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.symptomAssessment.editCta}</span>
          </button>
        </div>

        <div className="flex items-start justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div>
            <div className="text-xs font-bold text-slate-600 uppercase">
              {t.symptomAssessment.resultSections.severity}
            </div>
            <div className="mt-1 text-base font-bold text-slate-900">
              {t.symptomAssessment.severities[severity]}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onEditStep(4)}
            aria-label={`${t.symptomAssessment.editCta} ${t.symptomAssessment.resultSections.severity}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.symptomAssessment.editCta}</span>
          </button>
        </div>

        <div className="flex items-start justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div>
            <div className="text-xs font-bold text-slate-600 uppercase">
              {t.symptomAssessment.resultSections.progression}
            </div>
            <div className="mt-1 text-base font-bold text-slate-900">
              {t.symptomAssessment.progressions[progression]}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onEditStep(5)}
            aria-label={`${t.symptomAssessment.editCta} ${t.symptomAssessment.resultSections.progression}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.symptomAssessment.editCta}</span>
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1">
            <h3 className="text-sm font-bold text-slate-600 uppercase">
              {t.symptomAssessment.resultSections.followUpSigns}
            </h3>
            <dl className="mt-2 space-y-2 text-sm">
              {relevantQuestions.map((qKey) => {
                const ans = additionalAnswers[qKey] ?? 'not_sure';
                return (
                  <div key={qKey} className="flex flex-wrap justify-between gap-2 border-b border-slate-200 pb-1.5 last:border-b-0">
                    <dt className="font-medium text-slate-800">
                      {t.symptomAssessment.followUps[qKey]}
                    </dt>
                    <dd className="font-bold text-slate-900">
                      {t.symptomAssessment.followUpAnswers[ans]}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
          <button
            type="button"
            onClick={() => onEditStep(6)}
            aria-label={`${t.symptomAssessment.editCta} ${t.symptomAssessment.resultSections.followUpSigns}`}
            className="kiosk-touch-target inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100"
          >
            <Edit3 className="h-4 w-4" aria-hidden="true" />
            <span>{t.symptomAssessment.editCta}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
