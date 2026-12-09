import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { TRANSLATIONS } from '../i18n/translations';

describe('AarogyaPod Milestone 4: No-Login Patient Flow, Staff Auth & Sync Diagnostics', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem('aarogyapod.dev.classic_step_mode.v1', '1');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps Welcome, Language, Registration, and Dashboard completely free of patient login', async () => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/patients') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            status: 'success',
            data: {
              id: '550e8400-e29b-41d4-a716-446655440001',
              patient_code: 'AP-550E-8400',
              facility_id: null,
              ...body,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              storage_source: 'fastapi_sqlite_api',
              sync_status: 'pending',
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchSpy);

    const user = userEvent.setup();
    render(<App />);

    // No login wall on Welcome, Language, or Registration
    expect(screen.queryByLabelText(/Staff Email/i)).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.welcome.startScreeningCta })
    );
    await user.type(screen.getByLabelText(/Full Name/i), 'Basavaraj Patil');
    await user.type(screen.getByLabelText(/Age in Years/i), '67');
    await user.click(screen.getByLabelText(TRANSLATIONS.en.registrationForm.genderOptions.male));
    await user.type(screen.getByLabelText(/Village/i), 'Hubballi');
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.registrationForm.reviewConsentCta })
    );
    await user.click(screen.getByRole('checkbox'));
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.consent.confirmAndSaveCta })
    );

    expect(
      await screen.findByRole('heading', { name: /Welcome, Basavaraj Patil/i })
    ).toBeInTheDocument();

    // Confirm patient POST never required an Authorization header
    const postCall = fetchSpy.mock.calls.find((c) => c[1]?.method === 'POST');
    expect(postCall).toBeDefined();
    const headers = postCall?.[1]?.headers as Record<string, string> | undefined;
    expect(headers?.Authorization).toBeUndefined();
  });

  it('displays separate backend/local/cloud/sync status and handles Staff Sign-In, Sync, and Logout', async () => {
    let pendingCount = 2;
    let syncedCount = 1;
    let lastSync: string | null = null;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = (init?.method ?? 'GET').toUpperCase();

        const syncSnapshot = {
          backend_status: 'ok',
          local_db_status: 'connected',
          cloud_configured: true,
          cloud_status: 'connected',
          pending_count: pendingCount,
          syncing_count: 0,
          synced_count: syncedCount,
          failed_count: 0,
          last_successful_sync_at: lastSync,
        };

        if (url.endsWith('/api/sync/status') && method === 'GET') {
          return new Response(JSON.stringify({ status: 'success', data: syncSnapshot }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.endsWith('/api/auth/login') && method === 'POST') {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                access_token: 'staff-jwt-token',
                token_type: 'bearer',
                expires_at: null,
                staff: {
                  auth_user_id: 'uid-1',
                  profile_id: 'pid-1',
                  full_name: 'Kiran Worker',
                  role: 'healthcare_worker',
                  facility_id: 'fac-mandya-001',
                  is_active: true,
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.endsWith('/api/admin/overview') && method === 'GET') {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                total_patients: 3,
                pending_sync_count: pendingCount,
                failed_sync_count: 0,
                synced_count: syncedCount,
                recent_audit_logs: [
                  {
                    id: 'log-1',
                    staff_role: 'healthcare_worker',
                    action: 'STAFF_LOGIN',
                    resource_type: 'staff_session',
                    resource_id: 'pid-1',
                    timestamp: '2026-12-05T07:30:00Z',
                  },
                ],
                sync_status: syncSnapshot,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.endsWith('/api/sync/upload') && method === 'POST') {
          pendingCount = 0;
          syncedCount = 3;
          lastSync = '2026-12-05T07:35:00Z';
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                attempted_count: 2,
                synced_count: 2,
                conflict_skipped_count: 0,
                failed_count: 0,
                cloud_reachable: true,
                message: 'Synchronization complete: 2 uploaded, 0 remote-newer preserved, 0 failed.',
                status_snapshot: {
                  ...syncSnapshot,
                  pending_count: 0,
                  synced_count: 3,
                  last_successful_sync_at: lastSync,
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.endsWith('/api/auth/logout') && method === 'POST') {
          return new Response(
            JSON.stringify({ status: 'success', data: { logged_out: true } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ status: 'error' }), { status: 404 });
      })
    );

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.admin }));

    expect(
      await screen.findByRole('heading', { name: TRANSLATIONS.en.adminDashboard.title })
    ).toBeInTheDocument();
    expect(screen.getByText(TRANSLATIONS.en.adminDashboard.noPatientLoginBanner)).toBeInTheDocument();

    // Sign in as staff
    await user.type(
      screen.getByLabelText(TRANSLATIONS.en.adminDashboard.emailLabel),
      'worker@aarogyapod.test'
    );
    await user.type(
      screen.getByLabelText(TRANSLATIONS.en.adminDashboard.passwordLabel),
      'SecurePass!2026'
    );
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.adminDashboard.signInCta }));

    expect(await screen.findByText(/Kiran Worker/)).toBeInTheDocument();
    // Non-admin healthcare worker must not see admin audit log table
    expect(screen.queryByText('STAFF_LOGIN')).not.toBeInTheDocument();

    // Trigger manual sync
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.adminDashboard.syncNowCta }));
    expect(await screen.findByText(/2 uploaded/)).toBeInTheDocument();

    // Log out
    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.adminDashboard.signOutCta }));
    expect(
      await screen.findByRole('button', { name: TRANSLATIONS.en.adminDashboard.signInCta })
    ).toBeInTheDocument();
  });
});
