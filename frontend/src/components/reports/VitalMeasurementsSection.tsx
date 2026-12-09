import React from 'react';
import { Activity, Info } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { ReportVitalSection } from '../../types/reports';
import { MeasurementClassBadge } from './ReportStatusBadge';

interface VitalMeasurementsSectionProps {
  vitals: ReportVitalSection;
}

export const VitalMeasurementsSection: React.FC<VitalMeasurementsSectionProps> = ({ vitals }) => {
  const { t, language } = useKiosk();

  const formatTime = (iso: string | null): string => {
    if (!iso) return '—';
    try {
      const locale = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
      return new Intl.DateTimeFormat(locale, {
        dateStyle: 'short',
        timeStyle: 'medium',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const rows = [
    {
      key: 'hr',
      label: t.vitalMonitoring.cards.heartRateTitle,
      valueDisplay:
        vitals.heart_rate.value !== null
          ? `${vitals.heart_rate.value} ${vitals.heart_rate.unit}`
          : '—',
      classification: vitals.heart_rate.classification,
      source: vitals.heart_rate.device_id
        ? `${vitals.heart_rate.source ?? ''} (${vitals.heart_rate.device_id})`
        : '—',
      measuredAt: formatTime(vitals.heart_rate.measured_at),
    },
    {
      key: 'spo2',
      label: t.vitalMonitoring.cards.spo2Title,
      valueDisplay:
        vitals.spo2.value !== null ? `${vitals.spo2.value} ${vitals.spo2.unit}` : '—',
      classification: vitals.spo2.classification,
      source: vitals.spo2.device_id
        ? `${vitals.spo2.source ?? ''} (${vitals.spo2.device_id})`
        : '—',
      measuredAt: formatTime(vitals.spo2.measured_at),
    },
    {
      key: 'temp',
      label: t.vitalMonitoring.cards.temperatureTitle,
      valueDisplay:
        vitals.temperature.value !== null
          ? `${vitals.temperature.value.toFixed(1)} ${vitals.temperature.unit}`
          : '—',
      classification: vitals.temperature.classification,
      source: vitals.temperature.device_id
        ? `${vitals.temperature.source ?? ''} (${vitals.temperature.device_id})`
        : '—',
      measuredAt: formatTime(vitals.temperature.measured_at),
    },
    {
      key: 'bp',
      label: t.screeningReport.sections.bpLabel,
      valueDisplay:
        vitals.blood_pressure.systolic !== null && vitals.blood_pressure.diastolic !== null
          ? `${vitals.blood_pressure.systolic}/${vitals.blood_pressure.diastolic} ${vitals.blood_pressure.unit}`
          : t.vitalMonitoring.cards.bpUnavailableText,
      classification: vitals.blood_pressure.classification,
      source: vitals.blood_pressure.device_id
        ? `${vitals.blood_pressure.source ?? ''} (${vitals.blood_pressure.device_id})`
        : '—',
      measuredAt: formatTime(vitals.blood_pressure.measured_at),
    },
  ];

  return (
    <section
      aria-labelledby="report-vitals-heading"
      className="report-print-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <h2 id="report-vitals-heading" className="text-lg font-bold text-slate-900">
            {t.screeningReport.sections.vitalsTitle}
          </h2>
        </div>
        <MeasurementClassBadge classification={vitals.overall_classification} />
      </div>

      {vitals.overall_classification === 'SIMULATED' && (
        <div
          role="note"
          className="mt-3 flex items-start gap-2 rounded-xl border-2 border-amber-400 bg-amber-50 p-3 text-sm font-bold text-amber-950"
        >
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
          <span>{t.symptomAssessment.resultSections.vitalsSimulatedWarning}</span>
        </div>
      )}

      {!vitals.has_any_measurements && (
        <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm font-semibold text-slate-700">
          {t.screeningReport.partialVitalsNotice}
        </p>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-collapse text-start text-sm">
          <caption className="sr-only">{t.screeningReport.sections.vitalsTitle}</caption>
          <thead>
            <tr className="border-b-2 border-slate-200 bg-slate-50 text-slate-800">
              <th scope="col" className="px-3 py-2.5 text-start font-bold">
                {t.screeningReport.sections.metricCol}
              </th>
              <th scope="col" className="px-3 py-2.5 text-start font-bold">
                {t.screeningReport.sections.valueCol}
              </th>
              <th scope="col" className="px-3 py-2.5 text-start font-bold">
                {t.screeningReport.sections.classificationCol}
              </th>
              <th scope="col" className="px-3 py-2.5 text-start font-bold">
                {t.screeningReport.sections.sourceCol}
              </th>
              <th scope="col" className="px-3 py-2.5 text-start font-bold">
                {t.screeningReport.sections.timestampCol}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b border-slate-200">
                <td className="px-3 py-2.5 font-bold text-slate-900">{row.label}</td>
                <td className="px-3 py-2.5 font-mono font-bold text-slate-900">
                  {row.valueDisplay}
                </td>
                <td className="px-3 py-2.5">
                  <MeasurementClassBadge classification={row.classification} />
                </td>
                <td className="px-3 py-2.5 font-mono text-xs text-slate-700">{row.source}</td>
                <td className="px-3 py-2.5 text-xs text-slate-700">{row.measuredAt}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};
