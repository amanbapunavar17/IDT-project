import React from 'react';
import { AlertTriangle, CheckCircle2, Cpu, HelpCircle, XCircle } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { MeasurementClassification, ReportStatus } from '../../types/reports';

interface MeasurementClassBadgeProps {
  classification: MeasurementClassification;
}

export const MeasurementClassBadge: React.FC<MeasurementClassBadgeProps> = ({
  classification,
}) => {
  const { t } = useKiosk();

  if (classification === 'REAL') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-950">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
        <span>{t.screeningReport.classifications.REAL}</span>
      </span>
    );
  }
  if (classification === 'SIMULATED') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-950">
        <Cpu className="h-3.5 w-3.5 text-amber-800" aria-hidden="true" />
        <span>{t.screeningReport.classifications.SIMULATED}</span>
      </span>
    );
  }
  if (classification === 'INVALID') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-red-400 bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-950">
        <XCircle className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
        <span>{t.screeningReport.classifications.INVALID}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-800">
      <HelpCircle className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
      <span>{t.screeningReport.classifications.UNAVAILABLE}</span>
    </span>
  );
};

interface ReportStatusBadgeProps {
  status: ReportStatus;
}

export const ReportStatusBadge: React.FC<ReportStatusBadgeProps> = ({ status }) => {
  const { t } = useKiosk();
  const isPartial = status === 'completed_partial_vitals';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
        isPartial
          ? 'border-amber-400 bg-amber-50 text-amber-950'
          : 'border-emerald-400 bg-emerald-50 text-emerald-950'
      }`}
    >
      {isPartial ? (
        <AlertTriangle className="h-3.5 w-3.5 text-amber-800" aria-hidden="true" />
      ) : (
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
      )}
      <span>{t.screeningReport.reportStatuses[status]}</span>
    </span>
  );
};
