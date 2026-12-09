import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  Clock,
  Droplets,
  HeartPulse,
  Loader2,
  Play,
  Radio,
  Square,
  Thermometer,
  UserCheck,
} from 'lucide-react';
import { useKiosk } from '../context/KioskContext';
import { vitalsService, getVitalsWebSocketUrl } from '../services/vitalsService';
import {
  DeviceStatusInfo,
  MetricStatus,
  SignalQuality,
  SimulationScenario,
  VitalReadingPacket,
} from '../types/vitals';
import { SimulationModeBanner } from '../components/vitals/SimulationModeBanner';
import { DeviceConnectionStatus } from '../components/vitals/DeviceConnectionStatus';
import { VitalCard } from '../components/vitals/VitalCard';
import { MeasurementHistory } from '../components/vitals/MeasurementHistory';
import { EmergencyButton } from '../components/vitals/EmergencyButton';
import { ClinicalDisclaimerBanner } from '../components/ui/ClinicalDisclaimerBanner';

function mergeReading(
  existing: VitalReadingPacket[],
  incoming: VitalReadingPacket
): VitalReadingPacket[] {
  const withoutDup = existing.filter((item) => item.measurement_id !== incoming.measurement_id);
  return [incoming, ...withoutDup].slice(0, 50);
}

export const VitalMonitoringScreen: React.FC = () => {
  const { t, language, activePatient, setActiveScreen } = useKiosk();

  const [deviceStatus, setDeviceStatus] = useState<DeviceStatusInfo | null>(null);
  const [readings, setReadings] = useState<VitalReadingPacket[]>([]);
  const [scenario, setScenario] = useState<SimulationScenario>('normal');
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const patientId = activePatient?.id ?? null;

  const isMonitoring = Boolean(
    patientId &&
      deviceStatus?.simulation_running &&
      (!deviceStatus.active_patient_id || deviceStatus.active_patient_id === patientId)
  );

  const fetchInitialData = useCallback(async () => {
    if (!patientId) return;
    setErrorMsg(null);
    setHistoryError(null);

    const [statusResult, historyResult] = await Promise.allSettled([
      vitalsService.getDeviceStatus(),
      vitalsService.getPatientVitals(patientId, 20),
    ]);

    if (statusResult.status === 'fulfilled') {
      setDeviceStatus(statusResult.value);
      setScenario(statusResult.value.scenario_mode);
    } else {
      setErrorMsg(t.vitalMonitoring.backendUnavailableError);
    }

    if (historyResult.status === 'fulfilled') {
      setReadings(historyResult.value);
    } else {
      setHistoryError(t.vitalMonitoring.loadHistoryError);
    }
  }, [patientId, t.vitalMonitoring.backendUnavailableError, t.vitalMonitoring.loadHistoryError]);

  useEffect(() => {
    setReadings([]);
    setWsConnected(false);
    if (patientId) {
      void fetchInitialData();
    }
  }, [patientId, fetchInitialData]);

  // WebSocket live streaming subscription scoped strictly to active patient
  useEffect(() => {
    if (!patientId || !isMonitoring || typeof WebSocket === 'undefined') {
      setWsConnected(false);
      return;
    }

    let closedByCleanup = false;
    const ws = new WebSocket(getVitalsWebSocketUrl(patientId));

    ws.onopen = () => {
      if (!closedByCleanup) {
        setWsConnected(true);
      }
    };

    ws.onmessage = (event) => {
      if (closedByCleanup) return;
      try {
        const payload = JSON.parse(String(event.data));
        const candidate: VitalReadingPacket | null =
          payload?.type === 'vital_reading' && payload?.data
            ? (payload.data as VitalReadingPacket)
            : payload?.measurement_id && payload?.patient_id
            ? (payload as VitalReadingPacket)
            : null;

        if (candidate && candidate.patient_id === patientId) {
          setReadings((prev) => mergeReading(prev, candidate));
          setDeviceStatus((prev) =>
            prev
              ? {
                  ...prev,
                  last_reading_at: candidate.measured_at,
                }
              : prev
          );
        }

        if (payload?.device_status) {
          setDeviceStatus(payload.device_status as DeviceStatusInfo);
        } else if (payload?.type === 'device_status' && payload?.data) {
          setDeviceStatus(payload.data as DeviceStatusInfo);
        }
      } catch {
        // Ignore malformed frame safely
      }
    };

    ws.onerror = () => {
      if (!closedByCleanup) {
        setWsConnected(false);
      }
    };

    ws.onclose = () => {
      if (!closedByCleanup) {
        setWsConnected(false);
      }
    };

    return () => {
      closedByCleanup = true;
      setWsConnected(false);
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
    };
  }, [patientId, isMonitoring]);

  // REST fallback polling when monitoring is active and WebSocket is disconnected
  useEffect(() => {
    if (!patientId || !isMonitoring || wsConnected) {
      return;
    }

    const timer = window.setInterval(() => {
      void Promise.allSettled([
        vitalsService.getPatientVitals(patientId, 20),
        vitalsService.getDeviceStatus(),
      ]).then(([vitalsRes, statusRes]) => {
        if (vitalsRes.status === 'fulfilled') {
          setReadings(vitalsRes.value);
          setHistoryError(null);
        }
        if (statusRes.status === 'fulfilled') {
          setDeviceStatus(statusRes.value);
        }
      });
    }, 2500);

    return () => {
      window.clearInterval(timer);
    };
  }, [patientId, isMonitoring, wsConnected]);

  const handleStartSimulation = async () => {
    if (!patientId) return;
    setActionBusy(true);
    setErrorMsg(null);
    try {
      const updated = await vitalsService.startSimulation(patientId, {
        scenario,
      });
      setDeviceStatus(updated);
      const refreshed = await vitalsService.getPatientVitals(patientId, 20);
      setReadings(refreshed);
    } catch {
      setErrorMsg(t.vitalMonitoring.backendUnavailableError);
    } finally {
      setActionBusy(false);
    }
  };

  const handleStopSimulation = async () => {
    setActionBusy(true);
    setErrorMsg(null);
    try {
      const updated = await vitalsService.stopSimulation();
      setDeviceStatus(updated);
      setWsConnected(false);
    } catch {
      setErrorMsg(t.vitalMonitoring.backendUnavailableError);
    } finally {
      setActionBusy(false);
    }
  };

  const formatTime = (iso: string | null | undefined): string => {
    if (!iso) return t.vitalMonitoring.noMeasurementYet;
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

  const formatMetricStatus = (status: MetricStatus | undefined): string => {
    if (!status) return t.vitalMonitoring.metricStatuses.unavailable;
    return t.vitalMonitoring.metricStatuses[status] ?? status;
  };

  const formatSignalQuality = (quality: SignalQuality | undefined): string => {
    if (!quality) return t.vitalMonitoring.signalStates.unavailable;
    return t.vitalMonitoring.signalStates[quality] ?? quality;
  };

  if (!activePatient) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="space-y-6"
      >
        <SimulationModeBanner />
        <section className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <h1
            id="main-content"
            tabIndex={-1}
            className="text-2xl font-bold text-slate-900 sm:text-3xl"
          >
            {t.vitalMonitoring.noPatientTitle}
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-700">
            {t.vitalMonitoring.noPatientBody}
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={() => setActiveScreen('registration')}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl bg-teal-700 px-6 py-4 text-base font-bold text-white shadow-sm hover:bg-teal-800"
            >
              <span>{t.vitalMonitoring.goToRegistrationCta}</span>
            </button>
          </div>
        </section>
      </motion.div>
    );
  }

  const latest = readings[0] ?? null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      {/* Prominent non-clinical simulation notice */}
      <SimulationModeBanner />

      {/* Header & Controls */}
      <section className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h1
              id="main-content"
              tabIndex={-1}
              className="text-2xl font-bold text-slate-900 sm:text-3xl"
            >
              {t.vitalMonitoring.title}
            </h1>
            <p className="mt-1.5 text-base text-slate-700">{t.vitalMonitoring.subtitle}</p>
          </div>

          <div className="inline-flex items-center gap-2 rounded-2xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm font-bold text-teal-950">
            <UserCheck className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span>
              {t.vitalMonitoring.activePatientLabel}: {activePatient.fullName} ({activePatient.patientCode})
            </span>
          </div>
        </div>

        {/* Simulation Control Bar */}
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="min-w-[240px] flex-1">
            <label
              htmlFor="simulation-scenario-select"
              className="block text-sm font-bold text-slate-800"
            >
              {t.vitalMonitoring.scenarioLabel}
            </label>
            <select
              id="simulation-scenario-select"
              value={scenario}
              disabled={actionBusy}
              onChange={(e) => setScenario(e.target.value as SimulationScenario)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
            >
              <option value="normal">{t.vitalMonitoring.scenarios.normal}</option>
              <option value="poor_signal">{t.vitalMonitoring.scenarios.poor_signal}</option>
              <option value="sensor_unavailable">
                {t.vitalMonitoring.scenarios.sensor_unavailable}
              </option>
              <option value="disconnected">{t.vitalMonitoring.scenarios.disconnected}</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleStartSimulation()}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-base font-bold text-white shadow-xs hover:bg-teal-800 disabled:opacity-60"
            >
              {actionBusy && !isMonitoring ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-5 w-5" aria-hidden="true" />
              )}
              <span>
                {actionBusy && !isMonitoring
                  ? t.vitalMonitoring.startingLabel
                  : t.vitalMonitoring.startMonitoringCta}
              </span>
            </button>

            <button
              type="button"
              disabled={actionBusy || !isMonitoring}
              onClick={() => void handleStopSimulation()}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-5 py-3 text-base font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-50"
            >
              <Square className="h-5 w-5" aria-hidden="true" />
              <span>
                {actionBusy && isMonitoring
                  ? t.vitalMonitoring.stoppingLabel
                  : t.vitalMonitoring.stopMonitoringCta}
              </span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-bold text-red-900"
          >
            {errorMsg}
          </div>
        )}

        {/* Signal quality + Last measured strip */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
            <Radio className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <div>
              <div className="text-xs font-semibold text-slate-600">
                {t.vitalMonitoring.signalQualityLabel}
              </div>
              <div className="text-base font-bold text-slate-900">
                {formatSignalQuality(latest?.signal_quality)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
            <Clock className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <div>
              <div className="text-xs font-semibold text-slate-600">
                {t.vitalMonitoring.lastMeasuredLabel}
              </div>
              <div className="text-base font-bold text-slate-900">
                {formatTime(latest?.measured_at ?? deviceStatus?.last_reading_at)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Vital Cards Grid */}
      <section aria-label={t.vitalMonitoring.title} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <VitalCard
          title={t.vitalMonitoring.cards.heartRateTitle}
          valueDisplay={
            latest?.heart_rate.value !== null && latest?.heart_rate.value !== undefined
              ? String(latest.heart_rate.value)
              : '—'
          }
          unit={latest?.heart_rate.unit ?? 'bpm'}
          statusLabel={formatMetricStatus(latest?.heart_rate.status)}
          hint={t.vitalMonitoring.cards.heartRateHint}
          isSimulated={latest?.is_simulated ?? true}
          isAvailable={latest?.heart_rate.status === 'valid'}
          icon={<HeartPulse className="h-5 w-5" aria-hidden="true" />}
        />

        <VitalCard
          title={t.vitalMonitoring.cards.spo2Title}
          valueDisplay={
            latest?.spo2.value !== null && latest?.spo2.value !== undefined
              ? String(latest.spo2.value)
              : '—'
          }
          unit={latest?.spo2.unit ?? '%'}
          statusLabel={formatMetricStatus(latest?.spo2.status)}
          hint={t.vitalMonitoring.cards.spo2Hint}
          isSimulated={latest?.is_simulated ?? true}
          isAvailable={latest?.spo2.status === 'valid'}
          icon={<Droplets className="h-5 w-5" aria-hidden="true" />}
        />

        <VitalCard
          title={t.vitalMonitoring.cards.temperatureTitle}
          valueDisplay={
            latest?.temperature.value !== null && latest?.temperature.value !== undefined
              ? latest.temperature.value.toFixed(1)
              : '—'
          }
          unit={latest?.temperature.unit ?? '°C'}
          statusLabel={formatMetricStatus(latest?.temperature.status)}
          hint={t.vitalMonitoring.cards.temperatureHint}
          isSimulated={latest?.is_simulated ?? true}
          isAvailable={latest?.temperature.status === 'valid'}
          icon={<Thermometer className="h-5 w-5" aria-hidden="true" />}
        />

        {/* Blood pressure NEVER displays fake measurements */}
        <VitalCard
          title={t.vitalMonitoring.cards.bpTitle}
          valueDisplay={t.vitalMonitoring.cards.bpUnavailableText}
          statusLabel={t.vitalMonitoring.metricStatuses.not_available}
          hint={t.vitalMonitoring.cards.bpHint}
          isSimulated={false}
          isAvailable={false}
          icon={<Activity className="h-5 w-5" aria-hidden="true" />}
        />
      </section>

      {/* Device Connection Status */}
      <DeviceConnectionStatus
        deviceStatus={deviceStatus}
        wsConnected={wsConnected}
        isMonitoring={isMonitoring}
      />

      {/* Simulated Emergency Button */}
      <EmergencyButton patientId={activePatient.id} />

      {/* Measurement History Table */}
      {historyError && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950"
        >
          {historyError}
        </div>
      )}
      <MeasurementHistory readings={readings} />

      {/* Existing Clinical Disclaimer */}
      <ClinicalDisclaimerBanner />
    </motion.div>
  );
};
