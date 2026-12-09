import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Database, Search, UserCheck, UserPlus } from 'lucide-react';
import { useKiosk } from '../context/KioskContext';
import {
  CONSENT_VERSION,
  calculateAgeFromDob,
  patientService,
  PatientServiceError,
} from '../services/patientService';
import { GenderOption, PatientRecord, PatientRegistrationDraft } from '../types/patient';
import { NewPatientForm } from '../components/patient/NewPatientForm';
import { ConsentStep } from '../components/patient/ConsentStep';
import { ReturningPatientSearch } from '../components/patient/ReturningPatientSearch';
import { ClinicalDisclaimerBanner } from '../components/ui/ClinicalDisclaimerBanner';

type EntryMode = 'new' | 'returning';
type NewFlowStep = 'form' | 'consent';

function createEmptyDraft(lang: 'en' | 'kn' | 'hi'): PatientRegistrationDraft {
  return {
    fullName: '',
    ageInputMode: 'age',
    ageYearsInput: '',
    dateOfBirthInput: '',
    gender: '',
    mobileNumberInput: '',
    villageLocation: '',
    preferredLanguage: lang,
  };
}

function createSubmissionKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const RegistrationScreen: React.FC = () => {
  const { t, language, activePatient, selectActivePatient, setActiveScreen } = useKiosk();

  const [entryMode, setEntryMode] = useState<EntryMode>('new');
  const [newStep, setNewStep] = useState<NewFlowStep>('form');
  const [draft, setDraft] = useState<PatientRegistrationDraft>(() => createEmptyDraft(language));
  const [submissionKey, setSubmissionKey] = useState<string>(() => createSubmissionKey());
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleContinueToConsent = (validatedDraft: PatientRegistrationDraft) => {
    setDraft(validatedDraft);
    setSaveError(null);
    setSubmissionKey(createSubmissionKey());
    setNewStep('consent');
  };

  const handleConfirmSave = async (consentTextSnapshot: string) => {
    if (isSaving) return;
    setIsSaving(true);
    setSaveError(null);

    try {
      const resolvedAge =
        draft.ageInputMode === 'age'
          ? Number(draft.ageYearsInput.trim())
          : calculateAgeFromDob(draft.dateOfBirthInput);

      const saved = await patientService.createPatient({
        fullName: draft.fullName,
        ageYears: resolvedAge,
        dateOfBirth: draft.ageInputMode === 'dob' ? draft.dateOfBirthInput : null,
        gender: draft.gender as GenderOption,
        mobileNumber: draft.mobileNumberInput.trim() || null,
        villageLocation: draft.villageLocation,
        preferredLanguage: draft.preferredLanguage,
        consent: {
          consentGiven: true,
          consentTimestamp: new Date().toISOString(),
          consentVersion: CONSENT_VERSION,
          consentLanguage: language,
          consentTextSnapshot,
        },
        submissionKey,
      });

      selectActivePatient(saved);
      setDraft(createEmptyDraft(saved.preferredLanguage));
      setNewStep('form');
      setActiveScreen('dashboard');
    } catch (err) {
      if (err instanceof PatientServiceError) {
        if (err.code === 'BACKEND_UNAVAILABLE') {
          setSaveError(t.consent.backendUnavailableError);
        } else if (err.code === 'DUPLICATE_PATIENT_CODE') {
          setSaveError(t.consent.duplicateCodeError);
        } else if (err.code === 'VALIDATION_ERROR') {
          setSaveError(t.consent.validationSaveError);
        } else {
          setSaveError(t.consent.storageSaveError);
        }
      } else {
        setSaveError(t.consent.storageSaveError);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancelRegistration = () => {
    setDraft(createEmptyDraft(language));
    setNewStep('form');
    setSaveError(null);
    setActiveScreen('welcome');
  };

  const handleSelectReturningPatient = (patient: PatientRecord) => {
    selectActivePatient(patient);
    setActiveScreen('dashboard');
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      {/* Active Session Quick Return Banner */}
      {activePatient && (
        <div className="kiosk-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-emerald-600 bg-emerald-50 p-4 sm:px-6">
          <div className="flex items-center gap-3">
            <UserCheck className="h-6 w-6 shrink-0 text-emerald-700" aria-hidden="true" />
            <div>
              <span className="text-sm font-semibold text-emerald-900">
                {t.patientEntry.activeSessionBanner}{' '}
              </span>
              <span className="text-base font-bold text-slate-900">
                {activePatient.fullName} ({activePatient.patientCode})
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveScreen('dashboard')}
            className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
          >
            <span>{t.patientEntry.openDashboardCta}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Patient Entry Option Selector */}
      <section className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1
          id="main-content"
          tabIndex={-1}
          className="text-2xl font-bold text-slate-900 sm:text-3xl"
        >
          {t.patientEntry.title}
        </h1>
        <p className="mt-1.5 text-base text-slate-700 sm:text-lg">{t.patientEntry.subtitle}</p>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setEntryMode('new');
              setSaveError(null);
            }}
            aria-pressed={entryMode === 'new'}
            className={`kiosk-touch-target flex items-start gap-4 rounded-2xl border-2 p-5 text-start transition-colors ${
              entryMode === 'new'
                ? 'border-teal-700 bg-teal-50'
                : 'border-slate-300 bg-white hover:border-teal-600'
            }`}
          >
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
                entryMode === 'new' ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              <UserPlus className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <div className="text-xl font-bold text-slate-900">
                {t.patientEntry.newPatientTitle}
              </div>
              <p className="mt-1 text-sm leading-relaxed text-slate-700">
                {t.patientEntry.newPatientDesc}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setEntryMode('returning');
              setNewStep('form');
              setSaveError(null);
            }}
            aria-pressed={entryMode === 'returning'}
            className={`kiosk-touch-target flex items-start gap-4 rounded-2xl border-2 p-5 text-start transition-colors ${
              entryMode === 'returning'
                ? 'border-teal-700 bg-teal-50'
                : 'border-slate-300 bg-white hover:border-teal-600'
            }`}
          >
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
                entryMode === 'returning'
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              <Search className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <div className="text-xl font-bold text-slate-900">
                {t.patientEntry.returningPatientTitle}
              </div>
              <p className="mt-1 text-sm leading-relaxed text-slate-700">
                {t.patientEntry.returningPatientDesc}
              </p>
            </div>
          </button>
        </div>

        {/* Development Persistence Transparency Notice */}
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <Database className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
          <div>
            <span className="font-bold text-slate-900">{t.patientEntry.storageNoticeTitle}: </span>
            <span>{t.patientEntry.storageNoticeBody}</span>
          </div>
        </div>
      </section>

      {/* Active Sub-flow */}
      {entryMode === 'new' ? (
        newStep === 'form' ? (
          <NewPatientForm
            key={draft.preferredLanguage + '-' + newStep}
            initialDraft={{ ...draft, preferredLanguage: draft.preferredLanguage || language }}
            onContinueToConsent={handleContinueToConsent}
            onCancel={handleCancelRegistration}
          />
        ) : (
          <ConsentStep
            draft={draft}
            isSaving={isSaving}
            saveError={saveError}
            onConfirmSave={(snapshot) => void handleConfirmSave(snapshot)}
            onBackToEdit={() => setNewStep('form')}
            onCancelRegistration={handleCancelRegistration}
          />
        )
      ) : (
        <ReturningPatientSearch
          onSelectPatient={handleSelectReturningPatient}
          onSwitchToNewPatient={() => {
            setEntryMode('new');
            setNewStep('form');
          }}
        />
      )}

      <ClinicalDisclaimerBanner />
    </motion.div>
  );
};
