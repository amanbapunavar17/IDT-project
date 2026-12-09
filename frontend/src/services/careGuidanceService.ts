import { DoctorCareGuidanceCreateInput, DoctorCareGuidanceOut } from '../types/careGuidance';
import { apiRequest } from './apiClient';

interface ApiEnvelope<T> {
  status: 'success';
  data: T;
}

export const careGuidanceService = {
  async listApprovedForReport(
    reportId: string,
    options: { staffToken?: string | null; sessionToken?: string | null }
  ): Promise<DoctorCareGuidanceOut[]> {
    const headers: Record<string, string> = {};
    if (options.staffToken) {
      headers.Authorization = `Bearer ${options.staffToken}`;
    } else if (options.sessionToken) {
      headers['X-Kiosk-Session-Token'] = options.sessionToken;
    }
    const res = await apiRequest<ApiEnvelope<DoctorCareGuidanceOut[]>>(
      `/api/care-guidance/report/${encodeURIComponent(reportId)}`,
      { method: 'GET', headers }
    );
    return Array.isArray(res.data) ? res.data : [];
  },

  async listForPatient(patientId: string, token: string): Promise<DoctorCareGuidanceOut[]> {
    const res = await apiRequest<ApiEnvelope<DoctorCareGuidanceOut[]>>(
      `/api/care-guidance/patient/${encodeURIComponent(patientId)}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    return Array.isArray(res.data) ? res.data : [];
  },

  async createGuidance(
    payload: DoctorCareGuidanceCreateInput,
    token: string
  ): Promise<DoctorCareGuidanceOut> {
    const res = await apiRequest<ApiEnvelope<DoctorCareGuidanceOut>>('/api/care-guidance', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
    return res.data;
  },
};
