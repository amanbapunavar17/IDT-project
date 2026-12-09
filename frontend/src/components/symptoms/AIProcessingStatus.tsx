import React from 'react';
import { Bot, ShieldCheck, WifiOff } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { AIProcessingStatusCode, GeminiExtractionOutput } from '../../types/symptoms';

interface AIProcessingStatusProps {
  aiAssisted: boolean;
  aiStatus: AIProcessingStatusCode;
  offlineCompleted: boolean;
  aiExtracted: GeminiExtractionOutput | null;
}

export const AIProcessingStatus: React.FC<AIProcessingStatusProps> = ({
  aiAssisted,
  aiStatus,
  offlineCompleted,
  aiExtracted,
}) => {
  const { t } = useKiosk();

  return (
    <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {offlineCompleted ? (
            <WifiOff className="h-5 w-5 text-amber-700" aria-hidden="true" />
          ) : aiAssisted ? (
            <Bot className="h-5 w-5 text-teal-700" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-5 w-5 text-slate-700" aria-hidden="true" />
          )}
          <h3 className="text-base font-bold text-slate-900">
            {t.symptomAssessment.aiStatusTitle}
          </h3>
        </div>

        <div className="flex flex-wrap gap-2 text-xs font-bold">
          <span className="rounded-full bg-slate-200 px-3 py-1 text-slate-900">
            {offlineCompleted
              ? t.symptomAssessment.resultSections.modeOffline
              : t.symptomAssessment.resultSections.modeOnline}
          </span>
          <span className="rounded-full bg-teal-100 px-3 py-1 text-teal-950">
            {aiAssisted
              ? t.symptomAssessment.resultSections.geminiUsedYes
              : t.symptomAssessment.resultSections.geminiUsedNo}
          </span>
        </div>
      </div>

      <p className="mt-2 text-sm font-medium text-slate-700">
        {t.symptomAssessment.aiStatuses[aiStatus]}
      </p>

      {aiAssisted && aiExtracted && (
        <div className="mt-3 space-y-2 rounded-xl border border-teal-200 bg-white p-3.5 text-sm">
          <div>
            <div className="font-bold text-teal-900">
              {t.symptomAssessment.aiSummaryHeading}
            </div>
            <p className="mt-0.5 text-slate-800">{aiExtracted.plain_language_summary}</p>
          </div>
          {aiExtracted.missing_information.length > 0 && (
            <div>
              <div className="font-bold text-slate-700">
                {t.symptomAssessment.aiMissingInfoHeading}
              </div>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-700">
                {aiExtracted.missing_information.map((item, idx) => (
                  <li key={`${item}-${idx}`}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
