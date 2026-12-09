import React, { useId, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, X } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { LANGUAGE_OPTIONS } from '../../i18n/translations';
import { calculateAgeFromDob, normalizeMobileNumber } from '../../services/patientService';
import { LanguageCode } from '../../types/kiosk';
import { GenderOption, PatientRegistrationDraft } from '../../types/patient';

interface NewPatientFormProps {
  initialDraft: PatientRegistrationDraft;
  onContinueToConsent: (draft: PatientRegistrationDraft) => void;
  onCancel: () => void;
}

type FieldKey =
  | 'fullName'
  | 'ageYears'
  | 'dateOfBirth'
  | 'gender'
  | 'mobileNumber'
  | 'villageLocation';

type FieldErrors = Partial<Record<FieldKey, string>>;

export const NewPatientForm: React.FC<NewPatientFormProps> = ({
  initialDraft,
  onContinueToConsent,
  onCancel,
}) => {
  const { t, setLanguage } = useKiosk();
  const formId = useId();
  const [draft, setDraft] = useState<PatientRegistrationDraft>(initialDraft);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [submitAttempted, setSubmitAttempted] = useState<boolean>(false);

  const fullNameRef = useRef<HTMLInputElement>(null);
  const ageRef = useRef<HTMLInputElement>(null);
  const dobRef = useRef<HTMLInputElement>(null);
  const genderFirstRef = useRef<HTMLInputElement>(null);
  const mobileRef = useRef<HTMLInputElement>(null);
  const villageRef = useRef<HTMLInputElement>(null);

  const todayIso = new Date().toISOString().split('T')[0];

  const validateAll = (current: PatientRegistrationDraft): FieldErrors => {
    const errors: FieldErrors = {};
    const trimmedName = current.fullName.trim();
    if (!trimmedName) {
      errors.fullName = t.registrationForm.errors.fullNameRequired;
    } else if (trimmedName.length < 2 || trimmedName.length > 100) {
      errors.fullName = t.registrationForm.errors.fullNameLength;
    }

    if (current.ageInputMode === 'age') {
      const trimmedAge = current.ageYearsInput.trim();
      if (!trimmedAge) {
        errors.ageYears = t.registrationForm.errors.ageRequired;
      } else if (!/^\d+$/.test(trimmedAge)) {
        errors.ageYears = t.registrationForm.errors.ageRange;
      } else {
        const parsed = Number(trimmedAge);
        if (parsed < 0 || parsed > 125) {
          errors.ageYears = t.registrationForm.errors.ageRange;
        }
      }
    } else {
      if (!current.dateOfBirthInput) {
        errors.dateOfBirth = t.registrationForm.errors.dobRequired;
      } else if (calculateAgeFromDob(current.dateOfBirthInput) === null) {
        errors.dateOfBirth = t.registrationForm.errors.dobInvalid;
      }
    }

    if (!current.gender) {
      errors.gender = t.registrationForm.errors.genderRequired;
    }

    const trimmedMobile = current.mobileNumberInput.trim();
    if (trimmedMobile.length > 0) {
      const normalized = normalizeMobileNumber(trimmedMobile);
      if (!/^[6-9]\d{9}$/.test(normalized)) {
        errors.mobileNumber = t.registrationForm.errors.mobileInvalid;
      }
    }

    const trimmedVillage = current.villageLocation.trim();
    if (!trimmedVillage) {
      errors.villageLocation = t.registrationForm.errors.villageRequired;
    } else if (trimmedVillage.length < 2 || trimmedVillage.length > 120) {
      errors.villageLocation = t.registrationForm.errors.villageLength;
    }

    return errors;
  };

  const allErrors = validateAll(draft);

  const isFieldErrorShown = (field: FieldKey): boolean =>
    Boolean(allErrors[field] && (submitAttempted || touched[field]));

  const markTouched = (field: FieldKey) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitAttempted(true);

    const errors = validateAll(draft);
    const errorKeys = Object.keys(errors) as FieldKey[];
    if (errorKeys.length > 0) {
      const firstKey = errorKeys[0];
      if (firstKey === 'fullName') fullNameRef.current?.focus();
      else if (firstKey === 'ageYears') ageRef.current?.focus();
      else if (firstKey === 'dateOfBirth') dobRef.current?.focus();
      else if (firstKey === 'gender') genderFirstRef.current?.focus();
      else if (firstKey === 'mobileNumber') mobileRef.current?.focus();
      else if (firstKey === 'villageLocation') villageRef.current?.focus();
      return;
    }

    onContinueToConsent(draft);
  };

  const genderList: GenderOption[] = ['female', 'male', 'other', 'prefer_not_to_say'];

  const fullNameErrorShown = isFieldErrorShown('fullName');
  const ageErrorShown = isFieldErrorShown('ageYears');
  const dobErrorShown = isFieldErrorShown('dateOfBirth');
  const genderErrorShown = isFieldErrorShown('gender');
  const mobileErrorShown = isFieldErrorShown('mobileNumber');
  const villageErrorShown = isFieldErrorShown('villageLocation');

  const computedDobAge =
    draft.ageInputMode === 'dob' && draft.dateOfBirthInput
      ? calculateAgeFromDob(draft.dateOfBirthInput)
      : null;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-labelledby={`${formId}-heading`}
      className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9"
    >
      <div className="border-b border-slate-200 pb-5">
        <h2 id={`${formId}-heading`} className="text-2xl font-bold text-slate-900">
          {t.registrationForm.heading}
        </h2>
        <p className="mt-1.5 text-base text-slate-700">{t.registrationForm.subheading}</p>
      </div>

      {submitAttempted && Object.keys(allErrors).length > 0 && (
        <div
          role="alert"
          className="mt-6 rounded-2xl border-2 border-red-300 bg-red-50 p-4 text-red-950"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
            <div>
              <p className="font-bold">{t.registrationForm.validationSummaryTitle}</p>
              <ul className="mt-1.5 list-disc space-y-1 ps-5 text-sm font-medium">
                {Object.values(allErrors).map((msg, idx) => (
                  <li key={idx}>{msg}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {/* Full Name */}
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <label htmlFor={`${formId}-fullName`} className="text-base font-bold text-slate-900">
            {t.registrationForm.fullNameLabel}{' '}
            <span className="text-sm font-semibold text-red-700">
              ({t.common.requiredMarker})
            </span>
          </label>
          <span id={`${formId}-fullName-hint`} className="text-sm text-slate-600">
            {t.registrationForm.fullNameHint}
          </span>
          <input
            ref={fullNameRef}
            id={`${formId}-fullName`}
            name="fullName"
            type="text"
            required
            minLength={2}
            maxLength={100}
            autoComplete="name"
            enterKeyHint="next"
            value={draft.fullName}
            onChange={(e) => setDraft((prev) => ({ ...prev, fullName: e.target.value }))}
            onBlur={() => markTouched('fullName')}
            aria-invalid={fullNameErrorShown ? 'true' : 'false'}
            aria-describedby={
              fullNameErrorShown
                ? `${formId}-fullName-hint ${formId}-fullName-err`
                : `${formId}-fullName-hint`
            }
            className={`kiosk-touch-target w-full rounded-xl border-2 bg-white px-4 py-3 text-slate-900 ${
              fullNameErrorShown ? 'border-red-700 bg-red-50/40' : 'border-slate-400'
            }`}
          />
          {fullNameErrorShown && (
            <p
              id={`${formId}-fullName-err`}
              className="flex items-center gap-1.5 text-sm font-semibold text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{allErrors.fullName}</span>
            </p>
          )}
        </div>

        {/* Age or DOB */}
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:col-span-2">
          <fieldset>
            <legend className="text-base font-bold text-slate-900">
              {t.registrationForm.ageModeLegend}{' '}
              <span className="text-sm font-semibold text-red-700">
                ({t.common.requiredMarker})
              </span>
            </legend>

            <div className="mt-2.5 flex flex-wrap gap-3">
              <label
                htmlFor={`${formId}-mode-age`}
                className={`kiosk-touch-target inline-flex cursor-pointer items-center gap-2.5 rounded-xl border-2 px-4 py-2.5 text-base font-semibold ${
                  draft.ageInputMode === 'age'
                    ? 'border-teal-700 bg-teal-50 text-teal-950'
                    : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                <input
                  id={`${formId}-mode-age`}
                  name="ageInputMode"
                  type="radio"
                  value="age"
                  checked={draft.ageInputMode === 'age'}
                  onChange={() =>
                    setDraft((prev) => ({ ...prev, ageInputMode: 'age', dateOfBirthInput: '' }))
                  }
                  className="h-5 w-5 accent-teal-700"
                />
                <span>{t.registrationForm.ageModeYearsOption}</span>
              </label>

              <label
                htmlFor={`${formId}-mode-dob`}
                className={`kiosk-touch-target inline-flex cursor-pointer items-center gap-2.5 rounded-xl border-2 px-4 py-2.5 text-base font-semibold ${
                  draft.ageInputMode === 'dob'
                    ? 'border-teal-700 bg-teal-50 text-teal-950'
                    : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                <input
                  id={`${formId}-mode-dob`}
                  name="ageInputMode"
                  type="radio"
                  value="dob"
                  checked={draft.ageInputMode === 'dob'}
                  onChange={() =>
                    setDraft((prev) => ({ ...prev, ageInputMode: 'dob', ageYearsInput: '' }))
                  }
                  className="h-5 w-5 accent-teal-700"
                />
                <span>{t.registrationForm.ageModeDobOption}</span>
              </label>
            </div>
          </fieldset>

          {draft.ageInputMode === 'age' ? (
            <div className="flex flex-col gap-1.5 pt-1">
              <label htmlFor={`${formId}-ageYears`} className="text-base font-bold text-slate-900">
                {t.registrationForm.ageYearsLabel}
              </label>
              <span id={`${formId}-ageYears-hint`} className="text-sm text-slate-600">
                {t.registrationForm.ageYearsHint}
              </span>
              <input
                ref={ageRef}
                id={`${formId}-ageYears`}
                name="ageYears"
                type="text"
                inputMode="numeric"
                pattern="\d{1,3}"
                required
                enterKeyHint="next"
                value={draft.ageYearsInput}
                onChange={(e) => setDraft((prev) => ({ ...prev, ageYearsInput: e.target.value }))}
                onBlur={() => markTouched('ageYears')}
                aria-invalid={ageErrorShown ? 'true' : 'false'}
                aria-describedby={
                  ageErrorShown
                    ? `${formId}-ageYears-hint ${formId}-ageYears-err`
                    : `${formId}-ageYears-hint`
                }
                className={`kiosk-touch-target max-w-xs rounded-xl border-2 bg-white px-4 py-3 text-slate-900 ${
                  ageErrorShown ? 'border-red-700 bg-red-50/40' : 'border-slate-400'
                }`}
              />
              {ageErrorShown && (
                <p
                  id={`${formId}-ageYears-err`}
                  className="flex items-center gap-1.5 text-sm font-semibold text-red-700"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{allErrors.ageYears}</span>
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 pt-1">
              <label htmlFor={`${formId}-dob`} className="text-base font-bold text-slate-900">
                {t.registrationForm.dobLabel}
              </label>
              <span id={`${formId}-dob-hint`} className="text-sm text-slate-600">
                {t.registrationForm.dobHint}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={dobRef}
                  id={`${formId}-dob`}
                  name="dateOfBirth"
                  type="date"
                  max={todayIso}
                  autoComplete="bday"
                  required
                  value={draft.dateOfBirthInput}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, dateOfBirthInput: e.target.value }))
                  }
                  onBlur={() => markTouched('dateOfBirth')}
                  aria-invalid={dobErrorShown ? 'true' : 'false'}
                  aria-describedby={
                    dobErrorShown ? `${formId}-dob-hint ${formId}-dob-err` : `${formId}-dob-hint`
                  }
                  className={`kiosk-touch-target rounded-xl border-2 bg-white px-4 py-3 text-slate-900 ${
                    dobErrorShown ? 'border-red-700 bg-red-50/40' : 'border-slate-400'
                  }`}
                />
                {computedDobAge !== null && (
                  <span className="rounded-xl bg-teal-100 px-3.5 py-2 text-sm font-bold text-teal-950">
                    {computedDobAge} {t.patientDashboard.yearsSuffix}
                  </span>
                )}
              </div>
              {dobErrorShown && (
                <p
                  id={`${formId}-dob-err`}
                  className="flex items-center gap-1.5 text-sm font-semibold text-red-700"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{allErrors.dateOfBirth}</span>
                </p>
              )}
            </div>
          )}
        </div>

        {/* Gender */}
        <div className="flex flex-col gap-2 md:col-span-2">
          <fieldset aria-describedby={genderErrorShown ? `${formId}-gender-err` : undefined}>
            <legend className="text-base font-bold text-slate-900">
              {t.registrationForm.genderLegend}{' '}
              <span className="text-sm font-semibold text-red-700">
                ({t.common.requiredMarker})
              </span>
            </legend>

            <div className="mt-2.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {genderList.map((g, idx) => {
                const selected = draft.gender === g;
                return (
                  <label
                    key={g}
                    htmlFor={`${formId}-gender-${g}`}
                    className={`kiosk-touch-target flex cursor-pointer items-center gap-2.5 rounded-xl border-2 px-4 py-3 text-base font-semibold transition-colors ${
                      selected
                        ? 'border-teal-700 bg-teal-50 text-teal-950'
                        : 'border-slate-300 bg-white text-slate-900 hover:border-teal-600'
                    }`}
                  >
                    <input
                      ref={idx === 0 ? genderFirstRef : undefined}
                      id={`${formId}-gender-${g}`}
                      name="gender"
                      type="radio"
                      value={g}
                      checked={selected}
                      onChange={() => {
                        setDraft((prev) => ({ ...prev, gender: g }));
                        markTouched('gender');
                      }}
                      className="h-5 w-5 accent-teal-700"
                    />
                    <span>{t.registrationForm.genderOptions[g]}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          {genderErrorShown && (
            <p
              id={`${formId}-gender-err`}
              className="flex items-center gap-1.5 text-sm font-semibold text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{allErrors.gender}</span>
            </p>
          )}
        </div>

        {/* Village / Location */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${formId}-village`} className="text-base font-bold text-slate-900">
            {t.registrationForm.villageLabel}{' '}
            <span className="text-sm font-semibold text-red-700">
              ({t.common.requiredMarker})
            </span>
          </label>
          <span id={`${formId}-village-hint`} className="text-sm text-slate-600">
            {t.registrationForm.villageHint}
          </span>
          <input
            ref={villageRef}
            id={`${formId}-village`}
            name="villageLocation"
            type="text"
            required
            minLength={2}
            maxLength={120}
            enterKeyHint="next"
            value={draft.villageLocation}
            onChange={(e) => setDraft((prev) => ({ ...prev, villageLocation: e.target.value }))}
            onBlur={() => markTouched('villageLocation')}
            aria-invalid={villageErrorShown ? 'true' : 'false'}
            aria-describedby={
              villageErrorShown
                ? `${formId}-village-hint ${formId}-village-err`
                : `${formId}-village-hint`
            }
            className={`kiosk-touch-target w-full rounded-xl border-2 bg-white px-4 py-3 text-slate-900 ${
              villageErrorShown ? 'border-red-700 bg-red-50/40' : 'border-slate-400'
            }`}
          />
          {villageErrorShown && (
            <p
              id={`${formId}-village-err`}
              className="flex items-center gap-1.5 text-sm font-semibold text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{allErrors.villageLocation}</span>
            </p>
          )}
        </div>

        {/* Mobile Number (Optional) */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${formId}-mobile`} className="text-base font-bold text-slate-900">
            {t.registrationForm.mobileLabel}{' '}
            <span className="text-sm font-medium text-slate-600">
              ({t.common.optionalMarker})
            </span>
          </label>
          <span id={`${formId}-mobile-hint`} className="text-sm text-slate-600">
            {t.registrationForm.mobileHint}
          </span>
          <input
            ref={mobileRef}
            id={`${formId}-mobile`}
            name="mobileNumber"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            enterKeyHint="done"
            value={draft.mobileNumberInput}
            onChange={(e) => setDraft((prev) => ({ ...prev, mobileNumberInput: e.target.value }))}
            onBlur={() => markTouched('mobileNumber')}
            aria-invalid={mobileErrorShown ? 'true' : 'false'}
            aria-describedby={
              mobileErrorShown
                ? `${formId}-mobile-hint ${formId}-mobile-err`
                : `${formId}-mobile-hint`
            }
            className={`kiosk-touch-target w-full rounded-xl border-2 bg-white px-4 py-3 text-slate-900 ${
              mobileErrorShown ? 'border-red-700 bg-red-50/40' : 'border-slate-400'
            }`}
          />
          {mobileErrorShown && (
            <p
              id={`${formId}-mobile-err`}
              className="flex items-center gap-1.5 text-sm font-semibold text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{allErrors.mobileNumber}</span>
            </p>
          )}
        </div>

        {/* Preferred Language */}
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <label htmlFor={`${formId}-prefLang`} className="text-base font-bold text-slate-900">
            {t.registrationForm.preferredLanguageLabel}
          </label>
          <span id={`${formId}-prefLang-hint`} className="text-sm text-slate-600">
            {t.registrationForm.preferredLanguageHint}
          </span>
          <select
            id={`${formId}-prefLang`}
            name="preferredLanguage"
            value={draft.preferredLanguage}
            aria-describedby={`${formId}-prefLang-hint`}
            onChange={(e) => {
              const chosen = e.target.value as LanguageCode;
              setDraft((prev) => ({ ...prev, preferredLanguage: chosen }));
              setLanguage(chosen);
            }}
            className="kiosk-touch-target max-w-md rounded-xl border-2 border-slate-400 bg-white px-4 py-3 font-semibold text-slate-900"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.nativeName} ({opt.englishName})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Actions */}
      <div className="mt-8 flex flex-col-reverse gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:justify-between">
        <button
          type="button"
          onClick={onCancel}
          className="kiosk-touch-target inline-flex items-center justify-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-5 py-3 text-base font-bold text-slate-900 hover:bg-slate-100"
        >
          <X className="h-5 w-5" aria-hidden="true" />
          <span>{t.registrationForm.cancelCta}</span>
        </button>

        <button
          type="submit"
          className="kiosk-touch-target inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-6 py-3.5 text-base font-bold text-white hover:bg-teal-800"
        >
          <span>{t.registrationForm.reviewConsentCta}</span>
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </form>
  );
};
