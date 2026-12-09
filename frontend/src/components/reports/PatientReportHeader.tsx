import React from 'react';
import { Cloud, CloudOff, FileText } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { ScreeningReportOut } from '../../types/reports';
import { ReportStatusBadge } from './ReportStatusBadge';

interface PatientReportHeaderProps {
  report: ScreeningReportOut;
}

export const PatientReportHeader: React.FC<PatientReportHeaderProps> = ({ report }) => {
  const { t, language } = useKiosk();

  const formatDate = (iso: string): string => {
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

  const isSynced = report.sync_status === 'synced';

  return (
    <header className="report-print-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white">
            <FileText className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1
              id="main-content"
              tabIndex={-1}
              className="text-2xl font-bold text-slate-900 sm:text-3xl"
            >
              {t.screeningReport.screenTitle}
            </h1>
            <p className="mt-0.5 text-sm text-slate-700">{t.screeningReport.screenSubtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ReportStatusBadge status={report.report_status} />
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
              isSynced
                ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                : 'border-slate-300 bg-slate-100 text-slate-800'
            }`}
          >
            {isSynced ? (
              <Cloud className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            ) : (
              <CloudOff className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
            )}
            <span>
              {t.screeningReport.syncStatusLabel}:{' '}
              {isSynced
                ? t.screeningReport.syncStatuses.synced
                : t.screeningReport.syncStatuses.pending}
            </span>
          </span>
        </div>
      </div>

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <dt className="text-xs font-semibold text-slate-600">
            {t.screeningReport.reportCodeLabel}
          </dt>
          <dd className="mt-0.5 font-mono text-base font-bold text-teal-900">
            {report.report_code}
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <dt className="text-xs font-semibold text-slate-600">
            {t.screeningReport.generatedAtLabel}
          </dt>
          <dd className="mt-0.5 font-semibold text-slate-900">{formatDate(report.generated_at)}</dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <dt className="text-xs font-semibold text-slate-600">
            {t.brand.stationLabel}
          </dt>
          <dd className="mt-0.5 font-mono font-semibold text-slate-900">
            {report.facility_id ?? 'Local Station'}
          </dd>
        </div>
      </dl>
    </header>
  );
};
