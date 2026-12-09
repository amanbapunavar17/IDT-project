import React from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2, ClipboardCheck, HelpCircle } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { ReportClassificationSection } from '../../types/reports';

interface PreliminaryResultSectionProps {
  result: ReportClassificationSection;
}

export const PreliminaryResultSection: React.FC<PreliminaryResultSectionProps> = ({ result }) => {
  const { t } = useKiosk();

  const visuals = (() => {
    switch (result.preliminary_classification) {
      case 'emergency_attention':
        return {
          box: 'border-red-500 bg-red-50 text-red-950',
          Icon: AlertOctagon,
        };
      case 'urgent_medical_review':
        return {
          box: 'border-amber-500 bg-amber-50 text-amber-950',
          Icon: AlertTriangle,
        };
      case 'insufficient_information':
        return {
          box: 'border-slate-400 bg-slate-100 text-slate-900',
          Icon: HelpCircle,
        };
      default:
        return {
          box: 'border-teal-600 bg-teal-50 text-teal-950',
          Icon: CheckCircle2,
        };
    }
  })();

  const Icon = visuals.Icon;

  return (
    <section
      aria-labelledby="report-preliminary-heading"
      className="report-print-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <h2 id="report-preliminary-heading" className="text-lg font-bold text-slate-900">
            {t.screeningReport.sections.preliminaryTitle}
          </h2>
        </div>

        <span className="rounded-md bg-amber-100 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-950">
          {result.rule_validation_status} · v{result.rule_set_version}
        </span>
      </div>

      <div className={`mt-4 rounded-xl border-2 p-4 ${visuals.box}`}>
        <div className="flex items-center gap-2.5">
          <Icon className="h-6 w-6 shrink-0" aria-hidden="true" />
          <div>
            <div className="text-xs font-bold uppercase">
              {t.screeningReport.sections.classificationLabel}
            </div>
            <div className="text-lg font-bold">
              {t.symptomAssessment.riskLabels[result.preliminary_classification]}
            </div>
          </div>
        </div>
        <p className="mt-2 text-sm font-medium">{result.explanation}</p>
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
        <div className="text-xs font-bold text-slate-600 uppercase">
          {t.screeningReport.sections.recommendedNextStep}
        </div>
        <p className="mt-1 font-semibold text-slate-900">{result.recommended_next_step}</p>
      </div>

      <div className="mt-4 grid gap-4 text-xs sm:grid-cols-2">
        <div>
          <h3 className="font-bold text-slate-800 uppercase">
            {t.screeningReport.sections.ruleIdsLabel}
          </h3>
          <ul className="mt-1.5 space-y-1 text-slate-700">
            {result.triggered_rules.map((rule) => (
              <li key={rule.rule_id} className="font-mono">
                {rule.rule_id} ({rule.review_status})
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="font-bold text-slate-800 uppercase">
            {t.screeningReport.sections.limitationsLabel}
          </h3>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700">
            {result.important_limitations.map((lim, idx) => (
              <li key={idx}>{lim}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};
