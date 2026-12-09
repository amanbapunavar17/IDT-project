import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';

interface ReportDisclaimerProps {
  validationStatus?: 'NOT_CLINICALLY_VALIDATED' | 'CLINICALLY_VALIDATED';
}

export const ReportDisclaimer: React.FC<ReportDisclaimerProps> = ({
  validationStatus = 'NOT_CLINICALLY_VALIDATED',
}) => {
  const { t } = useKiosk();

  return (
    <aside
      role="note"
      aria-label={t.screeningReport.disclaimerTitle}
      className="report-print-card rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-800" aria-hidden="true" />
        <div className="space-y-1">
          <h2 className="text-base font-bold">{t.screeningReport.disclaimerTitle}</h2>
          <p className="text-sm font-bold leading-relaxed sm:text-base">
            {t.screeningReport.medicalDisclaimer}
          </p>
          {validationStatus === 'NOT_CLINICALLY_VALIDATED' && (
            <p className="text-xs font-semibold text-amber-900">
              {t.symptomAssessment.demonstrationNotice}
            </p>
          )}
        </div>
      </div>
    </aside>
  );
};
