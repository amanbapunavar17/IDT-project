import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { TRANSLATIONS } from '../i18n/translations';

describe('AarogyaPod Milestone 3 Backend Integration & Error States', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem('aarogyapod.dev.classic_step_mode.v1', '1');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('displays clear localized backend-unavailable error during registration when FastAPI is offline', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      })
    );

    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.welcome.startScreeningCta })
    );
    await user.type(screen.getByLabelText(/Full Name/i), 'Suresh Babu');
    await user.type(screen.getByLabelText(/Age in Years/i), '45');
    await user.click(screen.getByLabelText(TRANSLATIONS.en.registrationForm.genderOptions.male));
    await user.type(screen.getByLabelText(/Village/i), 'Hassan');
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.registrationForm.reviewConsentCta })
    );

    await user.click(screen.getByRole('checkbox'));
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.consent.confirmAndSaveCta })
    );

    expect(
      await screen.findByText(TRANSLATIONS.en.consent.backendUnavailableError)
    ).toBeInTheDocument();
  });

  it('displays localized backend-unavailable error during returning patient search when FastAPI is offline', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      })
    );

    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.welcome.startScreeningCta })
    );
    await user.click(
      screen.getByRole('button', {
        name: new RegExp(TRANSLATIONS.en.patientEntry.returningPatientTitle),
      })
    );
    await user.type(
      screen.getByLabelText(TRANSLATIONS.en.returningPatient.queryLabel),
      '9876543210'
    );
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.returningPatient.searchCta })
    );

    expect(
      await screen.findByText(TRANSLATIONS.en.returningPatient.backendUnavailableError)
    ).toBeInTheDocument();
  });

  it('surfaces FastAPI 422 validation errors cleanly when backend rejects a registration payload', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'error',
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Request validation failed.',
              details: [{ field: 'mobile_number', message: 'Invalid format' }],
            },
          }),
          { status: 422, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.welcome.startScreeningCta })
    );
    await user.type(screen.getByLabelText(/Full Name/i), 'Kavitha Rao');
    await user.type(screen.getByLabelText(/Age in Years/i), '39');
    await user.click(screen.getByLabelText(TRANSLATIONS.en.registrationForm.genderOptions.female));
    await user.type(screen.getByLabelText(/Village/i), 'Mysuru');
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.registrationForm.reviewConsentCta })
    );

    await user.click(screen.getByRole('checkbox'));
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.consent.confirmAndSaveCta })
    );

    expect(
      await screen.findByText(TRANSLATIONS.en.consent.validationSaveError)
    ).toBeInTheDocument();
  });
});
