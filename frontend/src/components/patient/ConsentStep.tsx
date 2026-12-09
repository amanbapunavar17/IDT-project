import React, { useId, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, ShieldCheck, X } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { LANGUAGE_OPTIONS } from '../../i18n/translations';
import { CONSENT_VERSION, calculateAgeFromDob, normalizeMobileNumber } from '../../services/patientService';
import { GenderOption, PatientRegistrationDraft } from '../../types/patient';

interface ConsentStepProps {
  draft: PatientRegistrationDraft;
  isSaving: boolean;
  saveError: string | null;
  onConfirmSave: (consentTextSnapshot: string) => void;
  onBackToEdit: () => void;
  onCancelRegistration: () => void;
}

export const ConsentStep: React.FC<ConsentStepProps> = ({
  draft,
  isSaving,
  saveError,
  onConfirmSave,
  onBackToEdit,
  onCancelRegistration,
}) => {
  const { t } = useKiosk();
  const consentId = useId();
  // Always starts unchecked — opening the screen never grants consent
  const [consentChecked, setConsentChecked] = useState<boolean>(false);
  const [consentError, setConsentError] = useState<boolean>(false);
  const checkboxRef = useRef<HTMLInputElement>(null);

  const resolvedAge =
    draft.ageInputMode === 'age'
      ? Number(draft.ageYearsInput.trim())
      : calculateAgeFromDob(draft.dateOfBirthInput);

  const preferredLangLabel =
    LANGUAGE_OPTIONS.find((l) => l.code === draft.preferredLanguage)?.nativeName ??
    draft.preferredLanguage;

  const normalizedMobile = draft.mobileNumberInput.trim()
    ? normalizeMobileNumber(draft.mobileNumberInput)
    : null;

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!consentChecked) {
      setConsentError(true);
      checkboxRef.current?.focus();
      return;
    }
    if (isSaving) return;

    const snapshot = `${t.consent.points.join(' | ')} :: ${t.consent.checkboxLabel}`;
    onConfirmSave(snapshot);
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-labelledby={`${consentId}-heading`}
      className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-700 text-white">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h2 id={`${consentId}-heading`} className="text-2xl font-bold text-slate-900">
              {t.consent.heading}
            </h2>
            <p className="mt-1 text-base text-slate-700">{t.consent.subheading}</p>
          </div>
        </div>
        <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700">
          {t.consent.versionLabel}: {CONSENT_VERSION}
        </span>
      </div>

      {/* Patient Summary Preview */}
      <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-5">
        <h3 className="text-base font-bold text-slate-900">{t.consent.patientReviewTitle}</h3>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="font-semibold text-slate-600">{t.registrationForm.fullNameLabel}</dt>
            <dd className="mt-0.5 text-base font-bold text-slate-900">{draft.fullName.trim()}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-600">{t.patientDashboard.ageGenderLabel}</dt>
            <dd className="mt-0.5 text-base font-bold text-slate-900">
              {resolvedAge !== null ? `${resolvedAge} ${t.patientDashboard.yearsSuffix}` : '—'} ·{' '}
              {draft.gender
                ? t.registrationForm.genderOptions[draft.gender as GenderOption]
                : '—'}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-600">{t.registrationForm.villageLabel}</dt>
            <dd className="mt-0.5 text-base font-bold text-slate-900">
              {draft.villageLocation.trim()}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-600">{t.registrationForm.mobileLabel}</dt>
            <dd className="mt-0.5 text-base font-bold text-slate-900">
              {normalizedMobile ?? t.returningPatient.notProvided}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-600">
              {t.registrationForm.preferredLanguageLabel}
            </dt>
            <dd className="mt-0.5 text-base font-bold text-slate-900">{preferredLangLabel}</dd>
          </div>
        </dl>
      </div>

      {/* Consent Explanation */}
      <div className="mt-6 rounded-2xl border border-sky-200 bg-sky-50/60 p-5">
        <h3 className="text-lg font-bold text-slate-900">{t.consent.explanationTitle}</h3>
        <ul className="mt-3 space-y-2.5">
          {t.consent.points.map((point, idx) => (
            <li key={idx} className="flex items-start gap-2.5 text-base text-slate-800">
              <CheckCircle2 className="mt-1 h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Explicit Unchecked Consent Checkbox */}
      <div className="mt-6">
        <label
          htmlFor={`${consentId}-checkbox`}
          className={`kiosk-touch-target flex cursor-pointer items-start gap-3.5 rounded-2xl border-2 p-4 transition-colors ${
            consentError
              ? 'border-red-700 bg-red-50'
              : consentChecked
              ? 'border-teal-700 bg-teal-50'
              : 'border-slate-400 bg-white hover:border-teal-600'
          }`}
        >
          <input
            ref={checkboxRef}
            id={`${consentId}-checkbox`}
            name="consentAccepted"
            type="checkbox"
            required
            checked={consentChecked}
            onChange={(e) => {
              setConsentChecked(e.target.checked);
              if (e.target.checked) setConsentError(false);
            }}
            aria-invalid={consentError ? 'true' : 'false'}
            aria-describedby={consentError ? `${consentId}-error` : undefined}
            className="mt-1 h-6 w-6 shrink-0 accent-teal-700"
          />
          <span className="text-base font-semibold leading-relaxed text-slate-900">
            {t.consent.checkboxLabel}
          </span>
        </label>

        {consentError && (
          <p
            id={`${consentId}-error`}
            role="alert"
            className="mt-2 flex items-center gap-2 text-sm font-bold text-red-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.consent.checkboxRequiredError}</span>
          </p>
        )}

        {saveError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border-2 border-red-300 bg-red-50 p-4 text-sm font-bold text-red-900"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
            <span>{saveError}</span>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="mt-8 flex flex-col-reverse gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={isSaving}
            onClick={onBackToEdit}
            className="kiosk-touch-target inline-flex items-center justify-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-5 py-3 text-base font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-60"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            <span>{t.consent.backToEditCta}</span>
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={onCancelRegistration}
            className="kiosk-touch-target inline-flex items-center justify-center gap-2 rounded-xl border-2 border-red-300 bg-white px-5 py-3 text-base font-bold text-red-800 hover:bg-red-50 disabled:opacity-60"
          >
            <X className="h-5 w-5" aria-hidden="true" />
            <span>{t.consent.cancelRegistrationCta}</span>
          </button>
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="kiosk-touch-target inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-6 py-3.5 text-base font-bold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          <span>{isSaving ? t.consent.savingLabel : t.consent.confirmAndSaveCta}</span>
        </button>
      </div>
    </form>
  );
};
