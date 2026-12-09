import {
  AdminOverviewData,
  StaffProfile,
  StaffSession,
  SyncRunResult,
  SyncStatusSnapshot,
} from '../types/admin';
import { ApiClientError, apiRequest } from './apiClient';

const STAFF_TOKEN_SESSION_KEY = 'aarogyapod.staff.token.v1';

interface ApiEnvelope<T> {
  status: 'success';
  data: T;
}

export const adminService = {
  getStoredToken(): string | null {
    try {
      if (typeof window === 'undefined' || !window.sessionStorage) return null;
      return window.sessionStorage.getItem(STAFF_TOKEN_SESSION_KEY);
    } catch {
      return null;
    }
  },

  setStoredToken(token: string | null): void {
    try {
      if (typeof window === 'undefined' || !window.sessionStorage) return;
      if (token) {
        window.sessionStorage.setItem(STAFF_TOKEN_SESSION_KEY, token);
      } else {
        window.sessionStorage.removeItem(STAFF_TOKEN_SESSION_KEY);
      }
    } catch {
      // Ignore storage restrictions
    }
  },

  async fetchSyncStatus(): Promise<SyncStatusSnapshot> {
    const res = await apiRequest<ApiEnvelope<SyncStatusSnapshot>>('/api/sync/status', {
      method: 'GET',
      timeoutMs: 5000,
    });
    return res.data;
  },

  async staffLogin(email: string, password: string): Promise<StaffSession> {
    const res = await apiRequest<ApiEnvelope<StaffSession>>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password }),
    });
    this.setStoredToken(res.data.access_token);
    return res.data;
  },

  async fetchStaffMe(token: string): Promise<StaffProfile> {
    try {
      const res = await apiRequest<ApiEnvelope<StaffProfile>>('/api/auth/me', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.data;
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'UNAUTHORIZED') {
        this.setStoredToken(null);
      }
      throw err;
    }
  },

  async staffLogout(token: string): Promise<void> {
    try {
      await apiRequest('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } finally {
      this.setStoredToken(null);
    }
  },

  async fetchAdminOverview(token: string): Promise<AdminOverviewData> {
    try {
      const res = await apiRequest<ApiEnvelope<AdminOverviewData>>('/api/admin/overview', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.data;
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'UNAUTHORIZED') {
        this.setStoredToken(null);
      }
      throw err;
    }
  },

  async triggerSyncUpload(token: string): Promise<SyncRunResult> {
    try {
      const res = await apiRequest<ApiEnvelope<SyncRunResult>>('/api/sync/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        timeoutMs: 15000,
      });
      return res.data;
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'UNAUTHORIZED') {
        this.setStoredToken(null);
      }
      throw err;
    }
  },
};
