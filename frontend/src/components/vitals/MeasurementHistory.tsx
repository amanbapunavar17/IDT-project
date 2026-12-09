import React from 'react';
import { useKiosk } from '../../context/KioskContext';
import { VitalReadingPacket } from '../../types/vitals';

interface MeasurementHistoryProps {
  readings: VitalReadingPacket[];
}

export const MeasurementHistory: React.FC<MeasurementHistoryProps> = ({ readings }) => {
  const { t, language } = useKiosk();

  const formatTime = (iso: string): string => {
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

  return (
    <section
      aria-labelledby="vital-history-heading"
      className="kiosk-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <h2 id="vital-history-heading" className="text-lg font-bold text-slate-900 sm:text-xl">
        {t.vitalMonitoring.historyTitle}
      </h2>

      {readings.length === 0 ? (
        <p className="mt-3 text-base text-slate-700">{t.vitalMonitoring.historyEmpty}</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-start text-sm">
            <caption className="visually-hidden">{t.vitalMonitoring.historyTitle}</caption>
            <thead>
              <tr className="border-b-2 border-slate-200 bg-slate-50 text-slate-800">
                <th scope="col" className="px-3 py-2.5 text-start font-bold">
                  {t.vitalMonitoring.historyCols.time}
                </th>
                <th scope="col" className="px-3 py-2.5 text-start font-bold">
                  {t.vitalMonitoring.historyCols.heartRate}
                </th>
                <th scope="col" className="px-3 py-2.5 text-start font-bold">
                  {t.vitalMonitoring.historyCols.spo2}
                </th>
                <th scope="col" className="px-3 py-2.5 text-start font-bold">
                  {t.vitalMonitoring.historyCols.temperature}
                </th>
                <th scope="col" className="px-3 py-2.5 text-start font-bold">
                  {t.vitalMonitoring.historyCols.bloodPressure}
                </th>
                <th scope="col" className="px-3 py-2.5 text-start font-bold">
                  {t.vitalMonitoring.historyCols.quality}
                </th>
                <th scope="col" className="px-3 py-2.5 text-start font-bold">
                  {t.vitalMonitoring.historyCols.source}
                </th>
              </tr>
            </thead>
            <tbody>
              {readings.map((item) => (
                <tr key={item.measurement_id} className="border-b border-slate-200">
                  <td className="px-3 py-2.5 whitespace-nowrap text-slate-800">
                    {formatTime(item.measured_at)}
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-slate-900">
                    {item.heart_rate.value !== null
                      ? `${item.heart_rate.value} ${item.heart_rate.unit}`
                      : t.vitalMonitoring.metricStatuses.unavailable}
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-slate-900">
                    {item.spo2.value !== null
                      ? `${item.spo2.value} ${item.spo2.unit}`
                      : t.vitalMonitoring.metricStatuses.unavailable}
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-slate-900">
                    {item.temperature.value !== null
                      ? `${item.temperature.value} °${item.temperature.unit}`
                      : t.vitalMonitoring.metricStatuses.unavailable}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">
                    {t.vitalMonitoring.cards.bpUnavailableText}
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-slate-800">
                    {t.vitalMonitoring.signalStates[item.signal_quality]}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-950">
                      {item.is_simulated ? t.vitalMonitoring.simulatedBadge : item.source}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
