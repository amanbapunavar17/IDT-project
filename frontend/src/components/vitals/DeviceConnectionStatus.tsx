import React from 'react';
import { Activity, CheckCircle2, Cpu, Wifi, WifiOff, XCircle } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { DeviceStatusInfo, SensorAvailabilityState } from '../../types/vitals';

interface DeviceConnectionStatusProps {
  deviceStatus: DeviceStatusInfo | null;
  wsConnected: boolean;
  isMonitoring: boolean;
}

export const DeviceConnectionStatus: React.FC<DeviceConnectionStatusProps> = ({
  deviceStatus,
  wsConnected,
  isMonitoring,
}) => {
  const { t } = useKiosk();

  const renderAvailabilityBadge = (state: SensorAvailabilityState) => {
    if (state === 'available') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-900">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          <span>{t.vitalMonitoring.sensorStates.available}</span>
        </span>
      );
    }
    if (state === 'poor_signal') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-950">
          <Activity className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
          <span>{t.vitalMonitoring.sensorStates.poor_signal}</span>
        </span>
      );
    }
    if (state === 'not_integrated') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-800">
          <XCircle className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
          <span>{t.vitalMonitoring.sensorStates.not_integrated}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-900">
        <XCircle className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
        <span>{t.vitalMonitoring.sensorStates.unavailable}</span>
      </span>
    );
  };

  const streamLabel = !isMonitoring
    ? t.vitalMonitoring.streamIdle
    : wsConnected
    ? t.vitalMonitoring.streamLive
    : t.vitalMonitoring.streamFallback;

  return (
    <section
      aria-labelledby="device-status-heading"
      className="kiosk-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-2.5">
          <Cpu className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <h2 id="device-status-heading" className="text-lg font-bold text-slate-900">
            {t.vitalMonitoring.deviceStatusTitle}
          </h2>
        </div>

        <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-semibold text-slate-800">
          {wsConnected && isMonitoring ? (
            <Wifi className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          ) : (
            <WifiOff className="h-4 w-4 text-slate-600" aria-hidden="true" />
          )}
          <span>
            {t.vitalMonitoring.streamStatusLabel}: {streamLabel}
          </span>
        </div>
      </div>

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <dt className="font-semibold text-slate-600">{t.vitalMonitoring.providerLabel}</dt>
          <dd className="mt-0.5 text-base font-bold text-slate-900">
            {deviceStatus?.provider_type === 'esp32'
              ? t.vitalMonitoring.providerEsp32
              : t.vitalMonitoring.providerSimulated}
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <dt className="font-semibold text-slate-600">{t.vitalMonitoring.deviceIdLabel}</dt>
          <dd className="mt-0.5 font-mono text-base font-bold text-slate-900">
            {deviceStatus?.device_id ?? '—'}
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <dt className="font-semibold text-slate-600">{t.vitalMonitoring.connectionLabel}</dt>
          <dd className="mt-0.5 text-base font-bold text-slate-900">
            {deviceStatus
              ? t.vitalMonitoring.connectionStates[deviceStatus.connection_status]
              : t.vitalMonitoring.connectionStates.disconnected}
          </dd>
        </div>
      </dl>

      {deviceStatus && (
        <div className="mt-4">
          <h3 className="text-sm font-bold text-slate-700">{t.vitalMonitoring.sensorsHeading}</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <span className="font-medium text-slate-800">
                {t.vitalMonitoring.sensorNames.max30102}
              </span>
              {renderAvailabilityBadge(deviceStatus.sensors.max30102)}
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <span className="font-medium text-slate-800">
                {t.vitalMonitoring.sensorNames.ds18b20}
              </span>
              {renderAvailabilityBadge(deviceStatus.sensors.ds18b20)}
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <span className="font-medium text-slate-800">
                {t.vitalMonitoring.sensorNames.blood_pressure}
              </span>
              {renderAvailabilityBadge(deviceStatus.sensors.blood_pressure)}
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <span className="font-medium text-slate-800">
                {t.vitalMonitoring.sensorNames.emergency_button}
              </span>
              {renderAvailabilityBadge(deviceStatus.sensors.emergency_button)}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
