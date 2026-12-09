import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { TRANSLATIONS } from '../i18n/translations';

class MockWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: MockWebSocket[] = [];

  url: string;
  readyState = MockWebSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  closed = false;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
    queueMicrotask(() => {
      if (!this.closed) {
        this.readyState = MockWebSocket.OPEN;
        this.onopen?.();
      }
    });
  }

  emitPacket(data: unknown) {
    this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(data) }));
  }

  triggerClose() {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.();
  }

  close() {
    this.closed = true;
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.();
  }
}

function buildActivePatientResponse() {
  return {
    id: '550e8400-e29b-41d4-a716-446655440055',
    patient_code: 'AP-550E-0055',
    full_name: 'Savitri Gowda',
    age_years: 54,
    date_of_birth: null,
    gender: 'female',
    mobile_number: null,
    village_location: 'Mandya',
    preferred_language: 'en',
    consent: {
      consent_given: true,
      consent_timestamp: '2026-12-05T09:00:00Z',
      consent_version: 'AAROGYAPOD-CONSENT-V1.0',
      consent_language: 'en',
      consent_text_snapshot: 'Consented for non-diagnostic screening.',
    },
    created_at: '2026-12-05T09:00:00Z',
    updated_at: '2026-12-05T09:00:00Z',
    storage_source: 'fastapi_sqlite_api',
    sync_status: 'pending_backend',
  };
}

describe('AarogyaPod Milestone 5: Vital Monitoring & Sensor Simulation UI', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem('aarogyapod.dev.classic_step_mode.v1', '1');
    MockWebSocket.instances = [];
    window.sessionStorage.setItem(
      'aarogyapod.session.active_patient_id.v1',
      '550e8400-e29b-41d4-a716-446655440055'
    );
    vi.stubGlobal('WebSocket', MockWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('renders VitalMonitoringScreen, Simulation Banner, Start/Stop controls, live WS vitals, unavailable BP, and Emergency Notice', async () => {
    const patient = buildActivePatientResponse();
    let simulationRunning = false;
    let vitalsList: unknown[] = [];

    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith(`/api/patients/${patient.id}`) && method === 'GET') {
        return new Response(JSON.stringify({ status: 'success', data: patient }), { status: 200 });
      }
      if (url.endsWith('/api/device/status') && method === 'GET') {
        return new Response(
          JSON.stringify({
            status: 'success',
            data: {
              provider_type: 'simulated',
              connection_status: simulationRunning ? 'connected' : 'disconnected',
              device_id: 'AAROGYAPOD-SIM-001',
              sensors: {
                max30102: 'available',
                ds18b20: 'available',
                blood_pressure: 'not_integrated',
                emergency_button: 'available',
              },
              simulation_running: simulationRunning,
              is_simulated: true,
              reading_interval_seconds: 2.0,
              last_reading_at: null,
              scenario_mode: 'normal',
              active_patient_id: simulationRunning ? patient.id : null,
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes(`/api/vitals/${patient.id}`) && method === 'GET') {
        return new Response(JSON.stringify({ status: 'success', data: vitalsList }), { status: 200 });
      }
      if (url.endsWith('/api/device/simulation/start') && method === 'POST') {
        simulationRunning = true;
        return new Response(
          JSON.stringify({
            status: 'success',
            data: {
              provider_type: 'simulated',
              connection_status: 'connected',
              device_id: 'AAROGYAPOD-SIM-001',
              sensors: {
                max30102: 'available',
                ds18b20: 'available',
                blood_pressure: 'not_integrated',
                emergency_button: 'available',
              },
              simulation_running: true,
              is_simulated: true,
              reading_interval_seconds: 2.0,
              last_reading_at: null,
              scenario_mode: 'normal',
              active_patient_id: patient.id,
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/api/device/simulation/stop') && method === 'POST') {
        simulationRunning = false;
        return new Response(
          JSON.stringify({
            status: 'success',
            data: {
              provider_type: 'simulated',
              connection_status: 'paused',
              device_id: 'AAROGYAPOD-SIM-001',
              sensors: {
                max30102: 'available',
                ds18b20: 'available',
                blood_pressure: 'not_integrated',
                emergency_button: 'available',
              },
              simulation_running: false,
              is_simulated: true,
              reading_interval_seconds: 2.0,
              last_reading_at: null,
              scenario_mode: 'normal',
              active_patient_id: patient.id,
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/api/emergency') && method === 'POST') {
        return new Response(
          JSON.stringify({
            status: 'success',
            data: {
              event_id: 'eeeeeeee-1111-2222-3333-444444444444',
              patient_id: patient.id,
              facility_id: 'fac-mandya-001',
              device_id: 'AAROGYAPOD-SIM-001',
              trigger_source: 'simulated_button',
              is_simulated: true,
              notes: 'Simulated emergency button pressed from Vital Monitoring screen.',
              acknowledged: false,
              acknowledged_by_staff_id: null,
              acknowledged_at: null,
              triggered_at: '2026-12-05T10:35:00Z',
              notice:
                'Recorded in local SQLite only. Simulated emergency event — no external emergency dispatch occurs.',
            },
          }),
          { status: 201 }
        );
      }
      return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchSpy);

    const user = userEvent.setup();
    render(<App />);

    // Navigate directly to Vitals screen via navigation bar
    await user.click(screen.getByRole('button', { name: /Vitals/i }));

    // Simulation warning banner and Blood Pressure unavailable display must appear
    expect(
      await screen.findByText(TRANSLATIONS.en.vitalMonitoring.simulationBannerTitle)
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(TRANSLATIONS.en.vitalMonitoring.cards.bpUnavailableText).length
    ).toBeGreaterThanOrEqual(1);

    // Start Simulation -> opens WebSocket
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.vitalMonitoring.startMonitoringCta })
    );

    expect(MockWebSocket.instances.length).toBeGreaterThanOrEqual(1);
    const activeWs = MockWebSocket.instances[MockWebSocket.instances.length - 1];
    expect(activeWs.url).toContain(`/ws/vitals?patient_id=${patient.id}`);

    // Emit live simulated packet via WebSocket
    await act(async () => {
      activeWs.emitPacket({
        measurement_id: '11111111-1111-1111-1111-111111111111',
        patient_id: patient.id,
        device_id: 'AAROGYAPOD-SIM-001',
        source: 'simulated',
        measured_at: '2026-12-05T10:32:00Z',
        heart_rate: { value: 78, unit: 'bpm', status: 'valid' },
        spo2: { value: 98, unit: '%', status: 'valid' },
        temperature: { value: 36.9, unit: '°C', status: 'valid' },
        blood_pressure: { systolic: null, diastolic: null, unit: 'mmHg', status: 'not_available' },
        signal_quality: 'good',
        is_simulated: true,
      });
    });

    expect(screen.getAllByText('78').length).toBeGreaterThan(0);
    expect(screen.getAllByText('36.9').length).toBeGreaterThan(0);

    // Trigger Simulated Emergency Button and verify non-dispatch notice
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.vitalMonitoring.emergencyTriggerCta })
    );
    expect(
      await screen.findByText(TRANSLATIONS.en.vitalMonitoring.emergencyNoticeNoExternalDispatch)
    ).toBeInTheDocument();

    // Stop Simulation
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.vitalMonitoring.stopMonitoringCta })
    );
    expect(simulationRunning).toBe(false);
  });

  it('falls back to REST polling when WebSocket disconnects and supports Kannada & Hindi translations', async () => {
    const patient = buildActivePatientResponse();
    let pollCount = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = (init?.method ?? 'GET').toUpperCase();

        if (url.endsWith(`/api/patients/${patient.id}`)) {
          return new Response(JSON.stringify({ status: 'success', data: patient }), { status: 200 });
        }
        if (url.endsWith('/api/device/status')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                provider_type: 'simulated',
                connection_status: 'connected',
                device_id: 'AAROGYAPOD-SIM-001',
                sensors: {
                  max30102: 'available',
                  ds18b20: 'available',
                  blood_pressure: 'not_integrated',
                  emergency_button: 'available',
                },
                simulation_running: true,
                is_simulated: true,
                reading_interval_seconds: 2.0,
                last_reading_at: '2026-12-05T10:33:00Z',
                scenario_mode: 'normal',
                active_patient_id: patient.id,
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes(`/api/vitals/${patient.id}`) && method === 'GET') {
          pollCount += 1;
          return new Response(
            JSON.stringify({
              status: 'success',
              data: [
                {
                  measurement_id: `22222222-2222-2222-2222-22222222222${pollCount}`,
                  patient_id: patient.id,
                  device_id: 'AAROGYAPOD-SIM-001',
                  source: 'simulated',
                  measured_at: '2026-12-05T10:33:00Z',
                  heart_rate: { value: 82, unit: 'bpm', status: 'valid' },
                  spo2: { value: 97, unit: '%', status: 'valid' },
                  temperature: { value: 37.1, unit: '°C', status: 'valid' },
                  blood_pressure: {
                    systolic: null,
                    diastolic: null,
                    unit: 'mmHg',
                    status: 'not_available',
                  },
                  signal_quality: 'good',
                  is_simulated: true,
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
      })
    );

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /Vitals/i }));
    expect(
      await screen.findByText(new RegExp(TRANSLATIONS.en.vitalMonitoring.streamLive, 'i'))
    ).toBeInTheDocument();

    // Disconnect WebSocket -> fallback indicator displays and REST polling kicks in
    const initialPollCount = pollCount;
    vi.useFakeTimers();
    const ws = MockWebSocket.instances[MockWebSocket.instances.length - 1];
    act(() => {
      ws.triggerClose();
    });

    expect(screen.getByText(/WebSocket Disconnected — Using REST Fallback/i)).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2600);
    });
    expect(pollCount).toBeGreaterThan(initialPollCount);

    vi.useRealTimers();

    // Switch to Kannada via Language screen and verify VitalMonitoringScreen translations
    await user.click(screen.getByRole('button', { name: /Language: English/i }));
    await user.click(screen.getByRole('button', { name: /ಕನ್ನಡ/i }));
    await user.click(screen.getByRole('button', { name: new RegExp(TRANSLATIONS.kn.nav.vitals) }));
    expect(
      await screen.findByText(TRANSLATIONS.kn.vitalMonitoring.simulationBannerTitle)
    ).toBeInTheDocument();

    // Switch to Hindi and verify VitalMonitoringScreen translations
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.kn.nav.language })
    );
    await user.click(screen.getByRole('button', { name: /हिन्दी/i }));
    await user.click(screen.getByRole('button', { name: new RegExp(TRANSLATIONS.hi.nav.vitals) }));
    expect(
      await screen.findByText(TRANSLATIONS.hi.vitalMonitoring.simulationBannerTitle)
    ).toBeInTheDocument();
  });
});
