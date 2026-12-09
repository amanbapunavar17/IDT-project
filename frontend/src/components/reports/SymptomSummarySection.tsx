import React from 'react';
import { ClipboardList } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { ReportSymptomSection } from '../../types/reports';
import { FollowUpQuestionKey } from '../../types/symptoms';

interface SymptomSummarySectionProps {
  symptoms: ReportSymptomSection;
}

export const SymptomSummarySection: React.FC<SymptomSummarySectionProps> = ({ symptoms }) => {
  const { t, language } = useKiosk();

  const formatTime = (iso: string): string => {
    try {
      const locale = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
      return new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'medium',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const additionalEntries = Object.entries(symptoms.additional_answers) as Array<
    [FollowUpQuestionKey, 'yes' | 'no' | 'not_sure']
  >;

  return (
    <section
      aria-labelledby="report-symptoms-heading"
      className="report-print-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
        <ClipboardList className="h-5 w-5 text-teal-700" aria-hidden="true" />
        <h2 id="report-symptoms-heading" className="text-lg font-bold text-slate-900">
          {t.screeningReport.sections.symptomsTitle}
        </h2>
      </div>

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
          <dt className="text-xs font-semibold text-slate-600">
            {t.screeningReport.sections.selectedSymptoms}
          </dt>
          <dd className="mt-0.5 text-base font-bold text-slate-900">
            {symptoms.selected_categories
              .map((cat) => t.symptomAssessment.categories[cat])
              .join(', ')}
          </dd>
          {symptoms.free_text_description && (
            <p className="mt-1.5 rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-800">
              <span className="font-bold">{t.screeningReport.sections.freeText}: </span>
              {symptoms.free_text_description}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <dt className="text-xs font-semibold text-slate-600">
            {t.symptomAssessment.resultSections.duration}
          </dt>
          <dd className="mt-0.5 font-bold text-slate-900">
            {t.symptomAssessment.durations[symptoms.duration_code]}
          </dd>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <dt className="text-xs font-semibold text-slate-600">
            {t.symptomAssessment.resultSections.severity} &amp;{' '}
            {t.symptomAssessment.resultSections.progression}
          </dt>
          <dd className="mt-0.5 font-bold text-slate-900">
            {t.symptomAssessment.severities[symptoms.severity]} ·{' '}
            {t.symptomAssessment.progressions[symptoms.progression]}
          </dd>
        </div>
      </dl>

      {additionalEntries.length > 0 && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
          <div className="text-xs font-bold text-slate-600 uppercase">
            {t.symptomAssessment.resultSections.followUpSigns}
          </div>
          <dl className="mt-2 grid gap-2 sm:grid-cols-2">
            {additionalEntries.map(([qKey, ans]) => (
              <div key={qKey} className="flex justify-between gap-2 rounded-lg bg-white px-3 py-1.5">
                <dt className="text-slate-700">{t.symptomAssessment.followUps[qKey]}</dt>
                <dd className="font-bold text-slate-900">
                  {t.symptomAssessment.followUpAnswers[ans]}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-4 text-xs font-semibold text-slate-700">
        <span>
          {t.screeningReport.sections.voiceConfirmedLabel}:{' '}
          {symptoms.voice_confirmed_used
            ? t.screeningReport.sections.voiceYes
            : t.screeningReport.sections.voiceNo}
        </span>
        <span>
          {t.screeningReport.sections.assessmentTime}: {formatTime(symptoms.assessed_at)}
        </span>
      </div>
    </section>
  );
};
