import {
  PatientHealthRecordOut,
  ReportGenerateInput,
  ScreeningReportOut,
} from '../types/reports';
import { ReviewStatus } from '../types/symptoms';
import { apiRequest, getApiBaseUrl } from './apiClient';

interface ApiEnvelope<T> {
  status: 'success';
  data: T;
}

export const reportService = {
  async generateReport(payload: ReportGenerateInput): Promise<ScreeningReportOut> {
    const res = await apiRequest<ApiEnvelope<ScreeningReportOut>>('/api/reports/generate', {
      method: 'POST',
      timeoutMs: 10000,
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async getReportById(
    reportId: string,
    options: { staffToken?: string | null; sessionToken?: string | null }
  ): Promise<ScreeningReportOut> {
    const headers: Record<string, string> = {};
    if (options.staffToken) {
      headers.Authorization = `Bearer ${options.staffToken}`;
    } else if (options.sessionToken) {
      headers['X-Kiosk-Session-Token'] = options.sessionToken;
    }
    const res = await apiRequest<ApiEnvelope<ScreeningReportOut>>(
      `/api/reports/${encodeURIComponent(reportId)}`,
      { method: 'GET', headers }
    );
    return res.data;
  },

  async listFacilityReports(token: string, limit = 25): Promise<ScreeningReportOut[]> {
    const res = await apiRequest<ApiEnvelope<ScreeningReportOut[]>>(
      `/api/reports/facility/list?limit=${limit}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    return res.data;
  },

  async getPatientHealthRecord(
    patientId: string,
    token: string
  ): Promise<PatientHealthRecordOut> {
    const res = await apiRequest<ApiEnvelope<PatientHealthRecordOut>>(
      `/api/patients/${encodeURIComponent(patientId)}/health-record`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    return res.data;
  },

  async reviewReport(
    reportId: string,
    reviewStatus: ReviewStatus,
    reviewNote: string | null,
    followUpRecommendation: string | null,
    token: string
  ): Promise<ScreeningReportOut> {
    const res = await apiRequest<ApiEnvelope<ScreeningReportOut>>(
      `/api/reports/${encodeURIComponent(reportId)}/review`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          review_status: reviewStatus,
          review_note: reviewNote,
          follow_up_recommendation: followUpRecommendation,
        }),
      }
    );
    return res.data;
  },

  async downloadReportBlob(
    reportId: string,
    format: 'json' | 'html',
    options: { staffToken?: string | null; sessionToken?: string | null }
  ): Promise<Blob> {
    const headers: Record<string, string> = {};
    if (options.staffToken) {
      headers.Authorization = `Bearer ${options.staffToken}`;
    } else if (options.sessionToken) {
      headers['X-Kiosk-Session-Token'] = options.sessionToken;
    }
    const url = `${getApiBaseUrl()}/api/reports/${encodeURIComponent(reportId)}/download?format=${format}`;
    const response = await fetch(url, { method: 'GET', headers });
    if (!response.ok) {
      throw new Error(`Download failed with HTTP ${response.status}`);
    }
    return await response.blob();
  },
};
