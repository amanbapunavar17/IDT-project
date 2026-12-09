import React, { useState } from 'react';
import { AlertOctagon, CheckCircle2, Loader2, ShieldAlert } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { vitalsService } from '../../services/vitalsService';
import { EmergencyEventOut } from '../../types/vitals';

interface EmergencyButtonProps {
  patientId: string;
}

export const EmergencyButton: React.FC<EmergencyButtonProps> = ({ patientId }) => {
  const { t, language } = useKiosk();
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [recordedEvent, setRecordedEvent] = useState<EmergencyEventOut | null>(null);
  const [acknowledgedLocally, setAcknowledgedLocally] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleTrigger = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    setAcknowledgedLocally(false);
    try {
      const created = await vitalsService.recordEmergencyEvent(
        patientId,
        'Simulated emergency button pressed from Vital Monitoring screen.'
      );
      setRecordedEvent(created);
    } catch {
      setErrorMsg(t.vitalMonitoring.backendUnavailableError);
    } finally {
      setSubmitting(false);
    }
  };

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

  return (
    <section
      aria-labelledby="simulated-emergency-heading"
      className="kiosk-card rounded-2xl border-2 border-red-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="simulated-emergency-heading" className="text-lg font-bold text-slate-900">
            {t.vitalMonitoring.emergencySectionTitle}
          </h2>
          <p className="mt-1 text-sm text-slate-700">{t.vitalMonitoring.emergencySectionDesc}</p>
        </div>

        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleTrigger()}
          className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl bg-red-700 px-5 py-3 text-base font-bold text-white hover:bg-red-800 disabled:opacity-60"
        >
          {submitting ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : (
            <AlertOctagon className="h-5 w-5" aria-hidden="true" />
          )}
          <span>
            {submitting
              ? t.vitalMonitoring.emergencyTriggeringLabel
              : t.vitalMonitoring.emergencyTriggerCta}
          </span>
        </button>
      </div>

      {errorMsg && (
        <p role="alert" className="mt-4 text-sm font-bold text-red-700">
          {errorMsg}
        </p>
      )}

      {recordedEvent && (
        <div
          role="alert"
          className="mt-4 rounded-2xl border-2 border-red-400 bg-red-50 p-4 text-red-950"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-red-700" aria-hidden="true" />
              <div>
                <h3 className="text-base font-bold">{t.vitalMonitoring.emergencyRecordedTitle}</h3>
                <p className="mt-1 text-sm font-semibold">
                  {t.vitalMonitoring.emergencyNoticeNoExternalDispatch}
                </p>
                <p className="mt-1 text-xs font-medium text-red-900">
                  {t.vitalMonitoring.emergencyTimestampLabel}:{' '}
                  {formatTime(recordedEvent.triggered_at)} · ID: {recordedEvent.event_id}
                </p>
              </div>
            </div>

            {acknowledgedLocally ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-100 px-3 py-2 text-sm font-bold text-emerald-950">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>{t.vitalMonitoring.emergencyLocalAckDone}</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setAcknowledgedLocally(true)}
                className="kiosk-touch-target rounded-xl border-2 border-red-700 bg-white px-4 py-2 text-sm font-bold text-red-900 hover:bg-red-100"
              >
                {t.vitalMonitoring.emergencyAcknowledgeLocalCta}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
