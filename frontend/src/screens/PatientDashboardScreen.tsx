import React from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  FileText,
  Info,
  Mic,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useKiosk } from '../context/KioskContext';
import { LANGUAGE_OPTIONS } from '../i18n/translations';
import { ClinicalDisclaimerBanner } from '../components/ui/ClinicalDisclaimerBanner';

export const PatientDashboardScreen: React.FC = () => {
  const {
    t,
    language,
    activePatient,
    isRestoringPatient,
    patientRestoreError,
    clearActivePatient,
    setActiveScreen,
    lastSymptomAssessment,
    lastScreeningReport,
  } = useKiosk();

  if (isRestoringPatient) {
    return (
      <div className="kiosk-card rounded-3xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-lg font-semibold text-slate-700">Loading patient session...</p>
      </div>
    );
  }

  if (!activePatient) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="space-y-6"
      >
        <section className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          {patientRestoreError && (
            <div
              role="alert"
              className="mb-5 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-950"
            >
              {t.consent.backendUnavailableError}
            </div>
          )}
          <h1
            id="main-content"
            tabIndex={-1}
            className="text-2xl font-bold text-slate-900 sm:text-3xl"
          >
            {t.patientDashboard.noPatientTitle}
          </h1>
          <p className="mt-2 max-w-2xl text-base text-slate-700 sm:text-lg">
            {t.patientDashboard.noPatientBody}
          </p>

          <button
            type="button"
            onClick={() => setActiveScreen('registration')}
            className="kiosk-touch-target mt-6 inline-flex items-center gap-2.5 rounded-2xl bg-teal-700 px-6 py-3.5 text-base font-bold text-white hover:bg-teal-800"
          >
            <UserPlus className="h-5 w-5" aria-hidden="true" />
            <span>{t.patientDashboard.goToRegistrationCta}</span>
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </section>

        <ClinicalDisclaimerBanner />
      </motion.div>
    );
  }

  const preferredLangLabel =
    LANGUAGE_OPTIONS.find((opt) => opt.code === activePatient.preferredLanguage)?.nativeName ??
    activePatient.preferredLanguage;

  const formatTimestamp = (iso: string): string => {
    try {
      const locale = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
      return new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      {/* Active Patient Profile Card */}
      <section className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <p className="text-sm font-bold tracking-wide text-teal-800 uppercase">
              {t.patientDashboard.patientCardTitle}
            </p>
            <h1
              id="main-content"
              tabIndex={-1}
              className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl"
            >
              {t.patientDashboard.welcomePrefix} {activePatient.fullName}
            </h1>
          </div>

          <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-900">
            <ShieldCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <span>
              {t.patientDashboard.consentStatusLabel}: {t.patientDashboard.consentVerifiedValue}
            </span>
          </div>
        </div>

        <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <dt className="text-xs font-bold text-slate-600 uppercase">
              {t.patientDashboard.patientCodeLabel}
            </dt>
            <dd className="mt-1 font-mono text-xl font-bold text-teal-900">
              {activePatient.patientCode}
            </dd>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <dt className="text-xs font-bold text-slate-600 uppercase">
              {t.patientDashboard.patientIdLabel}
            </dt>
            <dd className="mt-1 break-all font-mono text-sm font-semibold text-slate-900">
              {activePatient.id}
            </dd>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <dt className="text-xs font-bold text-slate-600 uppercase">
              {t.patientDashboard.preferredLanguageLabel}
            </dt>
            <dd className="mt-1 text-lg font-bold text-slate-900">{preferredLangLabel}</dd>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <dt className="text-xs font-bold text-slate-600 uppercase">
              {t.patientDashboard.registrationDateLabel}
            </dt>
            <dd className="mt-1 text-base font-semibold text-slate-900">
              {formatTimestamp(activePatient.createdAt)}
            </dd>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <dt className="text-xs font-bold text-slate-600 uppercase">
              {t.patientDashboard.villageLabel}
            </dt>
            <dd className="mt-1 text-base font-semibold text-slate-900">
              {activePatient.villageLocation}
            </dd>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <dt className="text-xs font-bold text-slate-600 uppercase">
              {t.patientDashboard.ageGenderLabel}
            </dt>
            <dd className="mt-1 text-base font-semibold text-slate-900">
              {activePatient.ageYears !== null
                ? `${activePatient.ageYears} ${t.patientDashboard.yearsSuffix}`
                : '—'}{' '}
              · {t.registrationForm.genderOptions[activePatient.gender]}
            </dd>
          </div>
        </dl>

        {/* Development Storage Transparency Banner */}
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <Database className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
          <div>
            <span className="font-bold text-slate-900">
              {t.patientDashboard.storageBadgeTitle}:{' '}
            </span>
            <span>{t.patientDashboard.storageBadgeBody}</span>
          </div>
        </div>
      </section>

      {/* Screening Workflow Progress (Honest State — No Measurements Yet) */}
      <section className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">
          {t.patientDashboard.workflowTitle}
        </h2>

        <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm font-medium text-sky-950">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" aria-hidden="true" />
          <span>{t.patientDashboard.workflowNoScreeningNote}</span>
        </div>

        <ol className="mt-5 space-y-3">
          {t.patientDashboard.steps.map((step, index) => {
            const hasSessionAssessment = Boolean(
              lastSymptomAssessment && lastSymptomAssessment.patient_id === activePatient.id
            );
            const hasSessionReport = Boolean(
              lastScreeningReport && lastScreeningReport.patient_id === activePatient.id
            );
            const isCompleted =
              step.id === 'registration' ||
              ((step.id === 'symptoms' || step.id === 'assessment') && hasSessionAssessment) ||
              (step.id === 'report' && hasSessionReport);
            return (
              <li
                key={step.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${
                  isCompleted
                    ? 'border-emerald-300 bg-emerald-50/70'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex items-start gap-3">
                  {isCompleted ? (
                    <CheckCircle2
                      className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700"
                      aria-hidden="true"
                    />
                  ) : (
                    <Clock className="mt-0.5 h-6 w-6 shrink-0 text-slate-500" aria-hidden="true" />
                  )}
                  <div>
                    <div className="text-base font-bold text-slate-900">
                      {index + 1}. {step.title}
                    </div>
                    <p className="text-sm text-slate-700">{step.detail}</p>
                  </div>
                </div>

                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    isCompleted
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-200 text-slate-800'
                  }`}
                >
                  {isCompleted
                    ? t.patientDashboard.statusCompleted
                    : t.patientDashboard.statusNotStarted}
                </span>
              </li>
            );
          })}
        </ol>

        {/* Clear Next-Step Navigation */}
        <div className="mt-7 border-t border-slate-200 pt-6">
          <h3 className="text-lg font-bold text-slate-900">{t.patientDashboard.nextStepsTitle}</h3>
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setActiveScreen('symptoms')}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-base font-bold text-white hover:bg-teal-800"
            >
              <Mic className="h-5 w-5" aria-hidden="true" />
              <span>{t.patientDashboard.startSymptomsCta}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setActiveScreen('vitals')}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border-2 border-teal-700 bg-white px-5 py-3 text-base font-bold text-teal-900 hover:bg-teal-50"
            >
              <Activity className="h-5 w-5 text-teal-700" aria-hidden="true" />
              <span>{t.patientDashboard.startVitalsCta}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveScreen('report')}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-base font-bold text-slate-900 hover:bg-slate-100"
            >
              <FileText className="h-5 w-5 text-slate-700" aria-hidden="true" />
              <span>{t.patientDashboard.viewReportBlueprintCta}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                clearActivePatient();
                setActiveScreen('registration');
              }}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-5 py-3 text-base font-semibold text-slate-800 hover:bg-slate-100"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>{t.patientDashboard.switchPatientCta}</span>
            </button>
          </div>
        </div>
      </section>

      <ClinicalDisclaimerBanner />
    </motion.div>
  );
};
