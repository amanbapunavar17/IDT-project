import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Loader2,
  ShieldAlert,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { useKiosk } from '../context/KioskContext';
import { symptomService } from '../services/symptomService';
import {
  DurationCode,
  FollowUpAnswer,
  FollowUpQuestionKey,
  ProgressionCode,
  SeverityCode,
  SymptomCategoryCode,
} from '../types/symptoms';
import { SymptomCategorySelector } from '../components/symptoms/SymptomCategorySelector';
import { DurationSelector } from '../components/symptoms/DurationSelector';
import { SeveritySelector } from '../components/symptoms/SeveritySelector';
import { ProgressionSelector } from '../components/symptoms/ProgressionSelector';
import { AssessmentReview } from '../components/symptoms/AssessmentReview';
import { PreliminaryResult } from '../components/symptoms/PreliminaryResult';
import { ClinicalDisclaimerBanner } from '../components/ui/ClinicalDisclaimerBanner';
import { VoiceAssistant } from '../components/voice/VoiceAssistant';
import { VoiceParsedStepProposal } from '../services/voice/voiceTypes';

const FOLLOW_UP_OPTIONS: FollowUpAnswer[] = ['yes', 'no', 'not_sure'];

export function getRelevantFollowUpQuestions(
  selectedCategories: SymptomCategoryCode[]
): FollowUpQuestionKey[] {
  const questions: FollowUpQuestionKey[] = [];

  if (!selectedCategories.includes('difficulty_breathing')) {
    questions.push('has_difficulty_breathing');
  }
  if (!selectedCategories.includes('chest_discomfort')) {
    questions.push('has_chest_discomfort');
  }

  questions.push('lost_consciousness');

  if (
    selectedCategories.some((c) =>
      ['vomiting', 'stomach_pain', 'fever', 'dizziness', 'other'].includes(c)
    )
  ) {
    questions.push('repeated_vomiting');
  }

  if (
    selectedCategories.some((c) =>
      ['weakness', 'fever', 'cough', 'dizziness', 'stomach_pain', 'chest_discomfort', 'other'].includes(
        c
      )
    )
  ) {
    questions.push('severe_weakness');
  }

  return questions;
}

interface SymptomAssessmentScreenProps {
  initialView?: 'wizard' | 'summary';
}

export const SymptomAssessmentScreen: React.FC<SymptomAssessmentScreenProps> = ({
  initialView = 'wizard',
}) => {
  const {
    t,
    language,
    activePatient,
    effectiveOnline,
    setActiveScreen,
    lastSymptomAssessment,
    setLastSymptomAssessment,
  } = useKiosk();

  const activeSessionResult =
    lastSymptomAssessment && activePatient && lastSymptomAssessment.patient_id === activePatient.id
      ? lastSymptomAssessment
      : null;
  const [step, setStep] = useState<number>(
    initialView === 'summary' && activeSessionResult ? 8 : 1
  );
  const [selectedCategories, setSelectedCategories] = useState<SymptomCategoryCode[]>([]);
  const [freeTextDescription, setFreeTextDescription] = useState<string>('');
  const [duration, setDuration] = useState<DurationCode | null>(null);
  const [severity, setSeverity] = useState<SeverityCode | null>(null);
  const [progression, setProgression] = useState<ProgressionCode | null>(null);
  const [additionalAnswers, setAdditionalAnswers] = useState<
    Partial<Record<FollowUpQuestionKey, FollowUpAnswer>>
  >({});
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submissionKey, setSubmissionKey] = useState<string>(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);

  const relevantQuestions = useMemo(
    () => getRelevantFollowUpQuestions(selectedCategories),
    [selectedCategories]
  );

  const goToStep = (nextStep: number) => {
    setValidationError(null);
    setStep(nextStep);
    window.setTimeout(() => {
      stepHeadingRef.current?.focus();
    }, 0);
  };

  const handleToggleCategory = (cat: SymptomCategoryCode) => {
    setValidationError(null);
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((item) => item !== cat) : [...prev, cat]
    );
  };

  const handleContinue = () => {
    if (step === 2 && selectedCategories.length === 0) {
      setValidationError(t.symptomAssessment.validation.selectSymptomRequired);
      return;
    }
    if (step === 3 && !duration) {
      setValidationError(t.symptomAssessment.validation.selectDurationRequired);
      return;
    }
    if (step === 4 && !severity) {
      setValidationError(t.symptomAssessment.validation.selectSeverityRequired);
      return;
    }
    if (step === 5 && !progression) {
      setValidationError(t.symptomAssessment.validation.selectProgressionRequired);
      return;
    }
    goToStep(Math.min(7, step + 1));
  };

  const handleBack = () => {
    goToStep(Math.max(1, step - 1));
  };

  const handleConfirmVoiceInput = (proposal: VoiceParsedStepProposal) => {
    setValidationError(null);
    if (proposal.step === 2) {
      if (proposal.selectedCategories && proposal.selectedCategories.length > 0) {
        setSelectedCategories((prev) => {
          const merged = new Set([...prev, ...proposal.selectedCategories!]);
          return Array.from(merged);
        });
      }
      if (proposal.freeText) {
        setFreeTextDescription((prev) =>
          prev.trim() ? `${prev.trim()} ${proposal.freeText}` : proposal.freeText!
        );
      }
      return;
    }
    if (proposal.step === 3 && proposal.duration) {
      setDuration(proposal.duration);
      return;
    }
    if (proposal.step === 4 && proposal.severity) {
      setSeverity(proposal.severity);
      return;
    }
    if (proposal.step === 5 && proposal.progression) {
      setProgression(proposal.progression);
      return;
    }
    if (proposal.step === 6 && proposal.followUpAnswers) {
      setAdditionalAnswers((prev) => ({
        ...prev,
        ...proposal.followUpAnswers,
      }));
    }
  };

  const handleSubmitAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePatient || selectedCategories.length === 0 || !duration || !severity || !progression) {
      return;
    }
    setSubmitting(true);
    setValidationError(null);

    try {
      const normalizedAdditional: Partial<Record<FollowUpQuestionKey, FollowUpAnswer>> = {};
      for (const qKey of relevantQuestions) {
        normalizedAdditional[qKey] = additionalAnswers[qKey] ?? 'not_sure';
      }

      const result = await symptomService.assessSymptoms({
        patient_id: activePatient.id,
        preferred_language: language,
        selected_categories: selectedCategories,
        free_text_description: freeTextDescription.trim() || null,
        duration_code: duration,
        severity,
        progression,
        additional_answers: normalizedAdditional,
        offline_mode: !effectiveOnline,
        request_ai_extraction: effectiveOnline && Boolean(freeTextDescription.trim()),
        submission_key: submissionKey,
      });
      setLastSymptomAssessment(result);
      goToStep(8);
    } catch {
      setValidationError(t.symptomAssessment.validation.backendUnavailable);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartNew = () => {
    setSelectedCategories([]);
    setFreeTextDescription('');
    setDuration(null);
    setSeverity(null);
    setProgression(null);
    setAdditionalAnswers({});
    setLastSymptomAssessment(null);
    setSubmissionKey(
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    );
    goToStep(1);
  };

  if (!activePatient) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="space-y-6"
      >
        <section className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <h1
            id="main-content"
            tabIndex={-1}
            className="text-2xl font-bold text-slate-900 sm:text-3xl"
          >
            {t.symptomAssessment.noPatientTitle}
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-700">
            {t.symptomAssessment.noPatientBody}
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={() => setActiveScreen('registration')}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl bg-teal-700 px-6 py-4 text-base font-bold text-white shadow-sm hover:bg-teal-800"
            >
              <span>{t.symptomAssessment.goToRegistrationCta}</span>
            </button>
          </div>
        </section>
      </motion.div>
    );
  }

  const currentHeading = (() => {
    switch (step) {
      case 1:
        return t.symptomAssessment.steps.introTitle;
      case 2:
        return t.symptomAssessment.steps.symptomsTitle;
      case 3:
        return t.symptomAssessment.steps.durationTitle;
      case 4:
        return t.symptomAssessment.steps.severityTitle;
      case 5:
        return t.symptomAssessment.steps.progressionTitle;
      case 6:
        return t.symptomAssessment.steps.additionalTitle;
      case 7:
        return t.symptomAssessment.steps.reviewTitle;
      default:
        return t.symptomAssessment.steps.resultTitle;
    }
  })();

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      {/* Offline Indicator Banner */}
      {!effectiveOnline && (
        <div
          role="status"
          className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950 shadow-xs"
        >
          <div className="flex items-start gap-3">
            <WifiOff className="mt-0.5 h-6 w-6 shrink-0 text-amber-800" aria-hidden="true" />
            <div>
              <h2 className="text-base font-bold">{t.symptomAssessment.offlineBannerTitle}</h2>
              <p className="mt-0.5 text-sm font-medium">{t.symptomAssessment.offlineBannerBody}</p>
            </div>
          </div>
        </div>
      )}

      {/* Main Guided Assessment Card */}
      <section className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="inline-flex items-center gap-2 rounded-2xl border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-bold text-teal-950">
            <UserCheck className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span>
              {t.symptomAssessment.activePatientLabel}: {activePatient.fullName} (
              {activePatient.patientCode})
            </span>
          </div>

          <div className="text-sm font-bold text-slate-700">
            {t.symptomAssessment.stepOfLabel} {step} / 8
          </div>
        </div>

        {/* Accessible Semantic Progress Bar */}
        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold text-slate-600">
            <label htmlFor="symptom-wizard-progress">{t.symptomAssessment.progressLabel}</label>
            <span>{Math.round((step / 8) * 100)}%</span>
          </div>
          <progress
            id="symptom-wizard-progress"
            value={step}
            max={8}
            className="h-3 w-full overflow-hidden rounded-full accent-teal-700"
          />
        </div>

        <h1
          id="main-content"
          ref={stepHeadingRef}
          tabIndex={-1}
          className="mt-6 text-2xl font-bold text-slate-900 focus:outline-none sm:text-3xl"
        >
          {currentHeading}
        </h1>

        <div className="mt-6 space-y-6">
          {step >= 1 && step <= 6 && (
            <VoiceAssistant
              step={step}
              followUpQuestions={step === 6 ? relevantQuestions : []}
              onConfirmAnswer={handleConfirmVoiceInput}
            />
          )}

          {step === 1 && (
            <div className="space-y-6">
              <p className="max-w-3xl text-lg leading-relaxed text-slate-700">
                {t.symptomAssessment.steps.introBody}
              </p>

              <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-950">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
                <span>{t.symptomAssessment.preliminaryDisclaimer}</span>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => goToStep(2)}
                  className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl bg-teal-700 px-7 py-4 text-lg font-bold text-white shadow-sm hover:bg-teal-800"
                >
                  <ClipboardList className="h-5 w-5" aria-hidden="true" />
                  <span>{t.symptomAssessment.steps.introStartCta}</span>
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <SymptomCategorySelector
              selectedCategories={selectedCategories}
              onToggleCategory={handleToggleCategory}
              freeTextDescription={freeTextDescription}
              onFreeTextChange={setFreeTextDescription}
              hasError={Boolean(validationError)}
            />
          )}

          {step === 3 && (
            <DurationSelector
              value={duration}
              onChange={(val) => {
                setValidationError(null);
                setDuration(val);
              }}
              hasError={Boolean(validationError)}
            />
          )}

          {step === 4 && (
            <SeveritySelector
              value={severity}
              onChange={(val) => {
                setValidationError(null);
                setSeverity(val);
              }}
              hasError={Boolean(validationError)}
            />
          )}

          {step === 5 && (
            <ProgressionSelector
              value={progression}
              onChange={(val) => {
                setValidationError(null);
                setProgression(val);
              }}
              hasError={Boolean(validationError)}
            />
          )}

          {step === 6 && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm font-medium text-sky-950">
                <p>{t.symptomAssessment.steps.additionalHint}</p>
                <p className="mt-1 font-semibold">
                  {t.symptomAssessment.steps.additionalNonAssumptionNote}
                </p>
              </div>

              <div className="space-y-4">
                {relevantQuestions.map((qKey) => {
                  const selectedAns = additionalAnswers[qKey];
                  return (
                    <fieldset
                      key={qKey}
                      className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
                    >
                      <legend className="px-1 text-base font-bold text-slate-900">
                        {t.symptomAssessment.followUps[qKey]}
                      </legend>
                      <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                        {FOLLOW_UP_OPTIONS.map((ans) => {
                          const inputId = `${qKey}-${ans}`;
                          const checked = selectedAns === ans;
                          return (
                            <div key={ans}>
                              <input
                                id={inputId}
                                name={`followup-${qKey}`}
                                type="radio"
                                value={ans}
                                checked={checked}
                                onChange={() =>
                                  setAdditionalAnswers((prev) => ({ ...prev, [qKey]: ans }))
                                }
                                className="peer sr-only"
                              />
                              <label
                                htmlFor={inputId}
                                className={`kiosk-touch-target flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-bold transition-colors peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-700 ${
                                  checked
                                    ? 'border-teal-800 bg-teal-50 text-teal-950'
                                    : 'border-slate-300 bg-white text-slate-900 hover:border-teal-600'
                                }`}
                              >
                                {checked && (
                                  <CheckCircle2 className="h-4 w-4 text-teal-700" aria-hidden="true" />
                                )}
                                <span>{t.symptomAssessment.followUpAnswers[ans]}</span>
                              </label>
                            </div>
                          );
                        })}
                      </div>
                    </fieldset>
                  );
                })}
              </div>
            </div>
          )}

          {step === 7 && duration && severity && progression && (
            <form onSubmit={(e) => void handleSubmitAssessment(e)} className="space-y-6">
              <p className="text-base text-slate-700">{t.symptomAssessment.steps.reviewHint}</p>
              <AssessmentReview
                selectedCategories={selectedCategories}
                freeTextDescription={freeTextDescription}
                duration={duration}
                severity={severity}
                progression={progression}
                additionalAnswers={additionalAnswers}
                relevantQuestions={relevantQuestions}
                onEditStep={goToStep}
              />

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5">
                <button
                  type="button"
                  onClick={handleBack}
                  disabled={submitting}
                  className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-5 py-3 text-base font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-50"
                >
                  <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                  <span>{t.symptomAssessment.backCta}</span>
                </button>

                <button
                  type="submit"
                  disabled={submitting}
                  className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl bg-teal-700 px-6 py-3.5 text-base font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  )}
                  <span>
                    {submitting
                      ? t.symptomAssessment.submittingLabel
                      : t.symptomAssessment.submitCta}
                  </span>
                </button>
              </div>
            </form>
          )}

          {step === 8 && activeSessionResult && (
            <PreliminaryResult
              assessment={activeSessionResult}
              onStartNew={handleStartNew}
              onGoToVitals={() => setActiveScreen('vitals')}
              onGenerateReport={() => setActiveScreen('report')}
            />
          )}

          {validationError && (
            <div
              role="alert"
              className="mt-5 flex items-center gap-2 rounded-xl border-2 border-red-400 bg-red-50 px-4 py-3 text-sm font-bold text-red-900"
            >
              <ShieldAlert className="h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
              <span>{validationError}</span>
            </div>
          )}

          {step >= 2 && step <= 6 && (
            <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5">
              <button
                type="button"
                onClick={handleBack}
                className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-5 py-3 text-base font-bold text-slate-900 hover:bg-slate-100"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                <span>{t.symptomAssessment.backCta}</span>
              </button>

              <button
                type="button"
                onClick={handleContinue}
                className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl bg-teal-700 px-6 py-3.5 text-base font-bold text-white shadow-sm hover:bg-teal-800"
              >
                <span>{t.symptomAssessment.continueCta}</span>
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </section>

      <ClinicalDisclaimerBanner />
    </motion.div>
  );
};
