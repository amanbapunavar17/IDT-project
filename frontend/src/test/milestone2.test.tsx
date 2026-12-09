import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { TRANSLATIONS } from '../i18n/translations';
import { patientService } from '../services/patientService';
import { installFastApiFetchStub } from './mockApiTransport';

describe('AarogyaPod Milestone 1 & 2 Regression (API-Backed)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem('aarogyapod.dev.classic_step_mode.v1', '1');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('preserves Milestone 1 functionality: Welcome, Language switching, Offline toggle, and Emergency dialog', async () => {
    installFastApiFetchStub();
    const user = userEvent.setup();
    render(<App />);

    expect(
      screen.getByRole('heading', { name: TRANSLATIONS.en.welcome.headline })
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');

    await user.click(screen.getByRole('button', { name: /ಕನ್ನಡ\s*Kannada/i }));
    expect(document.documentElement.lang).toBe('kn');
    expect(
      screen.getByRole('heading', { name: TRANSLATIONS.kn.welcome.headline })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ/ }));
    await user.click(screen.getByRole('button', { name: /हिन्दी.*Hindi/i }));
    expect(document.documentElement.lang).toBe('hi');
    expect(
      screen.getByRole('heading', { name: TRANSLATIONS.hi.languageScreen.title })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /English\s*English/i }));
    const offlineToggle = screen.getByRole('button', { name: /Online/i });
    await user.click(offlineToggle);
    expect(screen.getByRole('button', { name: /Offline Mode/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.common.emergencyHelp }));
    const dialog = screen.getByRole('dialog', { hidden: false });
    expect(dialog).toHaveAttribute('open');
    await user.click(
      within(dialog).getByRole('button', { name: TRANSLATIONS.en.emergencyDialog.cancel })
    );
    expect(dialog).not.toHaveAttribute('open');
  });

  it('blocks invalid form values and prevents registration without explicit consent', async () => {
    const { db } = installFastApiFetchStub();
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.welcome.startScreeningCta })
    );

    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.registrationForm.reviewConsentCta })
    );
    expect(
      screen.getByText(TRANSLATIONS.en.registrationForm.validationSummaryTitle)
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(TRANSLATIONS.en.registrationForm.errors.fullNameRequired).length
    ).toBeGreaterThanOrEqual(2);

    await user.type(screen.getByLabelText(/Full Name/i), 'Lakshmi Devi');
    await user.type(screen.getByLabelText(/Age in Years/i), '150');
    await user.click(screen.getByLabelText(TRANSLATIONS.en.registrationForm.genderOptions.female));
    await user.type(screen.getByLabelText(/Village/i), 'Mandya');
    await user.type(screen.getByLabelText(/Mobile Number/i), '12345');
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.registrationForm.reviewConsentCta })
    );

    expect(
      screen.getAllByText(TRANSLATIONS.en.registrationForm.errors.ageRange).length
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen.getAllByText(TRANSLATIONS.en.registrationForm.errors.mobileInvalid).length
    ).toBeGreaterThanOrEqual(2);

    const ageInput = screen.getByLabelText(/Age in Years/i);
    await user.clear(ageInput);
    await user.type(ageInput, '64');
    const mobileInput = screen.getByLabelText(/Mobile Number/i);
    await user.clear(mobileInput);
    await user.type(mobileInput, '9876543210');

    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.registrationForm.reviewConsentCta })
    );

    const consentCheckbox = screen.getByRole('checkbox');
    expect(consentCheckbox).not.toBeChecked();

    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.consent.confirmAndSaveCta })
    );
    expect(screen.getByText(TRANSLATIONS.en.consent.checkboxRequiredError)).toBeInTheDocument();
    expect(db).toHaveLength(0);
  });

  it('completes new patient registration via API, stores zero PII in localStorage, and restores on refresh', async () => {
    const { db } = installFastApiFetchStub();
    const user = userEvent.setup();
    const { unmount } = render(<App />);

    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.welcome.startScreeningCta })
    );

    await user.type(screen.getByLabelText(/Full Name/i), 'Ramesh Gowda');
    await user.type(screen.getByLabelText(/Age in Years/i), '52');
    await user.click(screen.getByLabelText(TRANSLATIONS.en.registrationForm.genderOptions.male));
    await user.type(screen.getByLabelText(/Village/i), 'Channapatna');
    await user.type(screen.getByLabelText(/Mobile Number/i), '9845012345');

    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.registrationForm.reviewConsentCta })
    );

    await user.click(screen.getByRole('checkbox'));
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.consent.confirmAndSaveCta })
    );

    expect(
      await screen.findByRole('heading', { name: /Welcome, Ramesh Gowda/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(TRANSLATIONS.en.patientDashboard.workflowNoScreeningNote)
    ).toBeInTheDocument();

    expect(db).toHaveLength(1);
    expect(db[0].storage_source).toBe('fastapi_sqlite_api');
    // Patient data must NOT be saved in browser localStorage
    expect(window.localStorage.getItem('aarogyapod.dev.patients.v1')).toBeNull();
    expect(window.localStorage.getItem('aarogyapod.dev.active_patient_id.v1')).toBeNull();

    // Dashboard navigation opens Milestone 6 symptom assessment workflow
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.patientDashboard.startSymptomsCta })
    );
    expect(
      screen.getByRole('heading', { name: TRANSLATIONS.en.symptomAssessment.steps.introTitle })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: TRANSLATIONS.en.nav.dashboard }));
    expect(
      screen.getByRole('heading', { name: /Welcome, Ramesh Gowda/i })
    ).toBeInTheDocument();

    // Browser refresh re-fetches active patient from backend using session pointer
    unmount();
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: /Welcome, Ramesh Gowda/i })
    ).toBeInTheDocument();
  });

  it('supports returning patient search for no-match, single-match, and multiple-match cases', async () => {
    const { db } = installFastApiFetchStub();
    const user = userEvent.setup();

    await patientService.createPatient({
      fullName: 'Anita Sharma',
      ageYears: 34,
      dateOfBirth: null,
      gender: 'female',
      mobileNumber: '9988776655',
      villageLocation: 'Tumakuru',
      preferredLanguage: 'hi',
      consent: {
        consentGiven: true,
        consentTimestamp: new Date().toISOString(),
        consentVersion: 'AAROGYAPOD-CONSENT-V1.0',
        consentLanguage: 'hi',
        consentTextSnapshot: 'test',
      },
      submissionKey: 'sub-1',
    });
    const second = await patientService.createPatient({
      fullName: 'Mohan Sharma',
      ageYears: 68,
      dateOfBirth: null,
      gender: 'male',
      mobileNumber: '9988776655',
      villageLocation: 'Tumakuru',
      preferredLanguage: 'en',
      consent: {
        consentGiven: true,
        consentTimestamp: new Date().toISOString(),
        consentVersion: 'AAROGYAPOD-CONSENT-V1.0',
        consentLanguage: 'en',
        consentTextSnapshot: 'test',
      },
      submissionKey: 'sub-2',
    });
    patientService.setActivePatientId(null);
    expect(db).toHaveLength(2);

    render(<App />);
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.welcome.startScreeningCta })
    );
    await user.click(
      screen.getByRole('button', {
        name: new RegExp(TRANSLATIONS.en.patientEntry.returningPatientTitle),
      })
    );

    const searchInput = screen.getByLabelText(TRANSLATIONS.en.returningPatient.queryLabel);

    await user.type(searchInput, '12');
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.returningPatient.searchCta })
    );
    expect(
      screen.getByText(TRANSLATIONS.en.returningPatient.invalidQueryError)
    ).toBeInTheDocument();

    await user.clear(searchInput);
    await user.type(searchInput, '9000000000');
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.returningPatient.searchCta })
    );
    expect(
      await screen.findByText(TRANSLATIONS.en.returningPatient.noMatchTitle)
    ).toBeInTheDocument();

    await user.clear(searchInput);
    await user.type(searchInput, '9988776655');
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.returningPatient.searchCta })
    );
    expect(
      await screen.findByText(TRANSLATIONS.en.returningPatient.multipleMatchTitle)
    ).toBeInTheDocument();
    expect(screen.getByText('Anita Sharma')).toBeInTheDocument();
    expect(screen.getByText('Mohan Sharma')).toBeInTheDocument();

    await user.clear(searchInput);
    await user.type(searchInput, second.patientCode);
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.returningPatient.searchCta })
    );
    expect(
      await screen.findByText(TRANSLATIONS.en.returningPatient.singleMatchTitle)
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.en.returningPatient.confirmProceedCta })
    );

    expect(
      await screen.findByRole('heading', { name: /Welcome, Mohan Sharma/i })
    ).toBeInTheDocument();
  });

  it('translates registration, consent, and dashboard completely in Kannada and Hindi', async () => {
    installFastApiFetchStub();
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /ಕನ್ನಡ\s*Kannada/i }));
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.kn.welcome.startScreeningCta })
    );
    expect(
      screen.getByRole('heading', { name: TRANSLATIONS.kn.patientEntry.title })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: TRANSLATIONS.kn.registrationForm.heading })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /ಭಾಷೆ:\s*ಕನ್ನಡ/ }));
    await user.click(screen.getByRole('button', { name: /हिन्दी.*Hindi/i }));
    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.hi.languageScreen.continueToRegistration })
    );

    expect(
      screen.getByRole('heading', { name: TRANSLATIONS.hi.registrationForm.heading })
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: TRANSLATIONS.hi.registrationForm.reviewConsentCta })
    );
    expect(
      screen.getAllByText(TRANSLATIONS.hi.registrationForm.errors.fullNameRequired).length
    ).toBeGreaterThanOrEqual(2);
  });
});
