import {
  DeviceStatusInfo,
  EmergencyEventOut,
  SimulationScenario,
  VitalReadingPacket,
} from '../types/vitals';
import { apiRequest, getApiBaseUrl } from './apiClient';

interface ApiEnvelope<T> {
  status: 'success';
  data: T;
}

export function getVitalsWebSocketUrl(patientId: string): string {
  const configuredWs = import.meta.env.VITE_WS_BASE_URL;
  const base =
    typeof configuredWs === 'string' && configuredWs.trim().length > 0
      ? configuredWs.trim().replace(/\/+$/, '')
      : getApiBaseUrl().replace(/^http/i, 'ws');

  return `${base}/ws/vitals?patient_id=${encodeURIComponent(patientId)}`;
}

export const vitalsService = {
  async getDeviceStatus(): Promise<DeviceStatusInfo> {
    const res = await apiRequest<ApiEnvelope<DeviceStatusInfo>>('/api/device/status', {
      method: 'GET',
      timeoutMs: 5000,
    });
    return res.data;
  },

  async startSimulation(
    patientId: string,
    options: { intervalSeconds?: number; scenario?: SimulationScenario } = {}
  ): Promise<DeviceStatusInfo> {
    const res = await apiRequest<ApiEnvelope<DeviceStatusInfo>>('/api/device/simulation/start', {
      method: 'POST',
      body: JSON.stringify({
        patient_id: patientId,
        interval_seconds: options.intervalSeconds ?? 2.0,
        scenario: options.scenario ?? 'normal',
      }),
    });
    return res.data;
  },

  async stopSimulation(): Promise<DeviceStatusInfo> {
    const res = await apiRequest<ApiEnvelope<DeviceStatusInfo>>('/api/device/simulation/stop', {
      method: 'POST',
    });
    return res.data;
  },

  async getPatientVitals(patientId: string, limit = 20): Promise<VitalReadingPacket[]> {
    const res = await apiRequest<ApiEnvelope<VitalReadingPacket[]>>(
      `/api/vitals/${encodeURIComponent(patientId)}?limit=${limit}`,
      { method: 'GET' }
    );
    return res.data;
  },

  async recordEmergencyEvent(
    patientId: string | null,
    notes?: string
  ): Promise<EmergencyEventOut> {
    const res = await apiRequest<ApiEnvelope<EmergencyEventOut>>('/api/emergency', {
      method: 'POST',
      body: JSON.stringify({
        patient_id: patientId,
        trigger_source: 'simulated_button',
        is_simulated: true,
        notes: notes ?? null,
      }),
    });
    return res.data;
  },
};
