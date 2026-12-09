import React from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  HelpCircle,
  ShieldAlert,
} from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { SymptomAssessmentOut } from '../../types/symptoms';
import { AIProcessingStatus } from './AIProcessingStatus';

interface PreliminaryResultProps {
  assessment: SymptomAssessmentOut;
  onStartNew: () => void;
  onGoToVitals: () => void;
  onGenerateReport?: () => void;
}

export const PreliminaryResult: React.FC<PreliminaryResultProps> = ({
  assessment,
  onStartNew,
  onGoToVitals,
  onGenerateReport,
}) => {
  const { t, language } = useKiosk();

  const formatTime = (iso: string | null): string => {
    if (!iso) return '—';
    try {
      const locale = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
      return new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'medium',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const urgencyStyles = (() => {
    switch (assessment.risk_category) {
      case 'emergency_attention':
        return {
          container: 'border-red-500 bg-red-50 text-red-950',
          badge: 'bg-red-700 text-white',
          Icon: AlertOctagon,
        };
      case 'urgent_medical_review':
        return {
          container: 'border-amber-500 bg-amber-50 text-amber-950',
          badge: 'bg-amber-800 text-white',
          Icon: AlertTriangle,
        };
      case 'insufficient_information':
        return {
          container: 'border-slate-400 bg-slate-100 text-slate-900',
          badge: 'bg-slate-700 text-white',
          Icon: HelpCircle,
        };
      default:
        return {
          container: 'border-teal-600 bg-teal-50 text-teal-950',
          badge: 'bg-teal-800 text-white',
          Icon: CheckCircle2,
        };
    }
  })();

  const UrgencyIcon = urgencyStyles.Icon;

  return (
    <div className="space-y-6">
      {/* Emergency Immediate Attention Notice (Non-dispatch) */}
      {assessment.risk_category === 'emergency_attention' && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-red-600 bg-red-50 p-5 text-red-950 shadow-xs"
        >
          <div className="flex items-start gap-3">
            <AlertOctagon className="mt-0.5 h-7 w-7 shrink-0 text-red-700" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-bold">{t.symptomAssessment.emergencyWarningTitle}</h2>
              <p className="mt-1 text-base font-semibold leading-relaxed">
                {t.symptomAssessment.emergencyWarningBody}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Demonstration & Preliminary Screening Disclaimers */}
      <div
        role="note"
        className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950"
      >
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
          <div className="space-y-1 text-sm">
            <p className="font-bold">{t.symptomAssessment.preliminaryDisclaimer}</p>
            <p className="font-semibold text-amber-900">{t.symptomAssessment.demonstrationNotice}</p>
          </div>
        </div>
      </div>

      {/* Urgency Card */}
      <section className={`rounded-2xl border-2 p-5 sm:p-6 ${urgencyStyles.container}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <UrgencyIcon className="h-7 w-7 shrink-0" aria-hidden="true" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wide">
                {t.symptomAssessment.steps.resultTitle}
              </div>
              <h2 className="text-xl font-bold sm:text-2xl">
                {t.symptomAssessment.riskLabels[assessment.risk_category]}
              </h2>
            </div>
          </div>

          <span className={`rounded-full px-3.5 py-1 text-xs font-bold ${urgencyStyles.badge}`}>
            {t.symptomAssessment.reviewStatuses[assessment.review_status]}
          </span>
        </div>

        <div className="mt-4 rounded-xl border border-current/15 bg-white/80 p-4 text-slate-900">
          <div className="text-xs font-bold text-slate-600 uppercase">
            {t.symptomAssessment.resultSections.recommendedNextStep}
          </div>
          <p className="mt-1 text-base font-semibold">{assessment.recommended_next_step}</p>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
          <Clock className="h-4 w-4" aria-hidden="true" />
          <span>
            {t.symptomAssessment.resultSections.assessedAt}: {formatTime(assessment.created_at)}
          </span>
        </div>
      </section>

      {/* Reported Structured Answers */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:col-span-2">
            <dt className="text-xs font-bold text-slate-600 uppercase">
              {t.symptomAssessment.resultSections.reportedSymptoms}
            </dt>
            <dd className="mt-1 text-base font-bold text-slate-900">
              {assessment.selected_categories
                .map((c) => t.symptomAssessment.categories[c])
                .join(', ')}
            </dd>
            {assessment.free_text_description && (
              <p className="mt-1.5 text-sm text-slate-700">{assessment.free_text_description}</p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <dt className="text-xs font-bold text-slate-600 uppercase">
              {t.symptomAssessment.resultSections.duration}
            </dt>
            <dd className="mt-1 text-base font-bold text-slate-900">
              {t.symptomAssessment.durations[assessment.duration_code]}
            </dd>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <dt className="text-xs font-bold text-slate-600 uppercase">
              {t.symptomAssessment.resultSections.severity} &amp;{' '}
              {t.symptomAssessment.resultSections.progression}
            </dt>
            <dd className="mt-1 text-base font-bold text-slate-900">
              {t.symptomAssessment.severities[assessment.severity]} ·{' '}
              {t.symptomAssessment.progressions[assessment.progression]}
            </dd>
          </div>
        </dl>
      </section>

      {/* Vital Measurements Context (Explicit Simulation / Unavailable Separation) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <h3 className="text-base font-bold text-slate-900">
            {t.symptomAssessment.resultSections.vitalsContext}
          </h3>
        </div>

        {!assessment.vital_context.has_measurements ? (
          <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm font-semibold text-slate-700">
            {t.symptomAssessment.resultSections.vitalsUnavailable}
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {assessment.vital_context.is_simulated && (
              <div
                role="note"
                className="rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-950"
              >
                {t.symptomAssessment.resultSections.vitalsSimulatedWarning}
              </div>
            )}
            <div className="grid gap-3 text-sm sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs font-semibold text-slate-600">
                  {t.vitalMonitoring.cards.heartRateTitle}
                </div>
                <div className="mt-0.5 text-lg font-bold text-slate-900">
                  {assessment.vital_context.heart_rate_bpm !== null
                    ? `${assessment.vital_context.heart_rate_bpm} bpm`
                    : '—'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs font-semibold text-slate-600">
                  {t.vitalMonitoring.cards.spo2Title}
                </div>
                <div className="mt-0.5 text-lg font-bold text-slate-900">
                  {assessment.vital_context.spo2_percent !== null
                    ? `${assessment.vital_context.spo2_percent}%`
                    : '—'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs font-semibold text-slate-600">
                  {t.vitalMonitoring.cards.temperatureTitle}
                </div>
                <div className="mt-0.5 text-lg font-bold text-slate-900">
                  {assessment.vital_context.temperature_celsius !== null
                    ? `${assessment.vital_context.temperature_celsius.toFixed(1)} °C`
                    : '—'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs font-semibold text-slate-600">
                  {t.symptomAssessment.resultSections.vitalsSource}
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                  {assessment.vital_context.source ?? '—'}
                </div>
                <div className="mt-0.5 text-xs text-slate-600">
                  {formatTime(assessment.vital_context.measured_at)}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* AI Processing & Offline Status */}
      <AIProcessingStatus
        aiAssisted={assessment.ai_assisted}
        aiStatus={assessment.ai_status}
        offlineCompleted={assessment.offline_completed}
        aiExtracted={assessment.ai_extracted}
      />

      {/* Triggered Safety Rules & Limitations */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <h3 className="text-base font-bold text-slate-900">
            {t.symptomAssessment.resultSections.triggeredRules}
          </h3>
        </div>
        <ul className="mt-3 space-y-2 text-sm">
          {assessment.triggered_rules.map((rule) => (
            <li key={rule.rule_id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-bold text-slate-900">{rule.rule_id}</span>
                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-950">
                  {rule.validation_status} · v{rule.version}
                </span>
              </div>
              <p className="mt-1 text-slate-700">{rule.rationale}</p>
            </li>
          ))}
        </ul>

        <h4 className="mt-5 text-sm font-bold text-slate-800">
          {t.symptomAssessment.resultSections.limitations}
        </h4>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-slate-700">
          {assessment.important_limitations.map((limitation, idx) => (
            <li key={idx}>{limitation}</li>
          ))}
        </ul>
      </section>

      {/* Next Navigation Actions */}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onStartNew}
          className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-5 py-3 text-base font-bold text-slate-900 hover:bg-slate-100"
        >
          <span>{t.symptomAssessment.startNewCta}</span>
        </button>

        <button
          type="button"
          onClick={onGoToVitals}
          className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border border-teal-700 bg-white px-5 py-3 text-base font-bold text-teal-800 hover:bg-teal-50"
        >
          <span>{t.symptomAssessment.goToVitalsCta}</span>
        </button>
        {onGenerateReport && (
          <button
            type="button"
            onClick={onGenerateReport}
            className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-base font-bold text-white hover:bg-teal-800"
          >
            <span>{t.screeningReport.generateReportCta}</span>
          </button>
        )}
      </div>
    </div>
  );
};
