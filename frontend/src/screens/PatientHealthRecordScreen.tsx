import React, { useCallback, useEffect, useId, useState } from 'react';
import { ClipboardCheck, FolderHeart, Loader2, RefreshCw } from 'lucide-react';
import { useKiosk } from '../context/KioskContext';
import { adminService } from '../services/adminService';
import { reportService } from '../services/reportService';
import { careGuidanceService } from '../services/careGuidanceService';
import { StaffRole } from '../types/admin';
import { DoctorCareGuidanceOut } from '../types/careGuidance';
import { PatientHealthRecordOut, ScreeningReportOut } from '../types/reports';
import { ReviewStatus } from '../types/symptoms';
import { ReportStatusBadge } from '../components/reports/ReportStatusBadge';
import { MeasurementClassBadge } from '../components/reports/ReportStatusBadge';
import { PatientReportHeader } from '../components/reports/PatientReportHeader';
import { ReportDisclaimer } from '../components/reports/ReportDisclaimer';
import { PatientInformationSection } from '../components/reports/PatientInformationSection';
import { VitalMeasurementsSection } from '../components/reports/VitalMeasurementsSection';
import { SymptomSummarySection } from '../components/reports/SymptomSummarySection';
import { PreliminaryResultSection } from '../components/reports/PreliminaryResultSection';
import { HealthcareReviewSection } from '../components/reports/HealthcareReviewSection';
import { DoctorCareGuidanceSection } from '../components/reports/DoctorCareGuidanceSection';
import { ReportActions } from '../components/reports/ReportActions';

const REVIEW_STATUSES: ReviewStatus[] = [
  'pending_review',
  'reviewed',
  'referred',
  'follow_up_required',
];

interface PatientHealthRecordScreenProps {
  staffRole?: StaffRole;
}

export const PatientHealthRecordScreen: React.FC<PatientHealthRecordScreenProps> = ({
  staffRole = 'healthcare_worker',
}) => {
  const { t, language } = useKiosk();
  const fieldId = useId();

  const [facilityReports, setFacilityReports] = useState<ScreeningReportOut[]>([]);
  const [patientIdInput, setPatientIdInput] = useState<string>('');
  const [selectedRecord, setSelectedRecord] = useState<PatientHealthRecordOut | null>(null);
  const [inspectedReport, setInspectedReport] = useState<ScreeningReportOut | null>(null);
  const [guidances, setGuidances] = useState<DoctorCareGuidanceOut[]>([]);
  const [loadingList, setLoadingList] = useState<boolean>(false);
  const [loadingRecord, setLoadingRecord] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [reviewStatus, setReviewStatus] = useState<ReviewStatus>('reviewed');
  const [reviewNote, setReviewNote] = useState<string>('');
  const [followUpRec, setFollowUpRec] = useState<string>('');
  const [savingReview, setSavingReview] = useState<boolean>(false);
  const [reviewSavedNotice, setReviewSavedNotice] = useState<boolean>(false);

  // Doctor-only guidance creation state
  const [guidanceText, setGuidanceText] = useState<string>('');
  const [medicineName, setMedicineName] = useState<string>('');
  const [dosage, setDosage] = useState<string>('');
  const [durationText, setDurationText] = useState<string>('');
  const [allergyChecked, setAllergyChecked] = useState<boolean>(false);
  const [contraindicationChecked, setContraindicationChecked] = useState<boolean>(false);
  const [guidanceSavedNotice, setGuidanceSavedNotice] = useState<boolean>(false);

  const loadFacilityReports = useCallback(async () => {
    const token = adminService.getStoredToken();
    if (!token) return;
    setLoadingList(true);
    try {
      const list = await reportService.listFacilityReports(token, 25);
      setFacilityReports(Array.isArray(list) ? list : []);
    } catch {
      // Fail gracefully in diagnostics view
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadFacilityReports();
  }, [loadFacilityReports]);

  const openHealthRecord = async (targetPatientId: string) => {
    const cleanId = targetPatientId.trim();
    const token = adminService.getStoredToken();
    if (!cleanId || !token) return;

    setLoadingRecord(true);
    setErrorMsg(null);
    setReviewSavedNotice(false);
    try {
      const record = await reportService.getPatientHealthRecord(cleanId, token);
      setSelectedRecord(record);
      const firstReport = record.reports[0] ?? null;
      setInspectedReport(firstReport);
      if (firstReport) {
        setReviewStatus(firstReport.healthcare_review.review_status);
        setReviewNote(firstReport.healthcare_review.review_note ?? '');
        setFollowUpRec(firstReport.healthcare_review.follow_up_recommendation ?? '');
      }
      try {
        const list = await careGuidanceService.listForPatient(cleanId, token);
        setGuidances(list);
      } catch {
        setGuidances([]);
      }
    } catch {
      setErrorMsg(t.healthRecord.loadError);
    } finally {
      setLoadingRecord(false);
    }
  };

  const handleSaveReportReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = adminService.getStoredToken();
    if (!inspectedReport || !token) return;
    setSavingReview(true);
    setReviewSavedNotice(false);
    setErrorMsg(null);
    try {
      const updated = await reportService.reviewReport(
        inspectedReport.report_id,
        reviewStatus,
        reviewNote.trim() || null,
        followUpRec.trim() || null,
        token
      );
      setInspectedReport(updated);
      setFacilityReports((prev) =>
        prev.map((r) => (r.report_id === updated.report_id ? updated : r))
      );
      if (selectedRecord) {
        setSelectedRecord({
          ...selectedRecord,
          reports: selectedRecord.reports.map((r) =>
            r.report_id === updated.report_id ? updated : r
          ),
        });
      }
      setReviewSavedNotice(true);
    } catch {
      setErrorMsg(t.healthRecord.loadError);
    } finally {
      setSavingReview(false);
    }
  };

  const formatDate = (iso: string): string => {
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
    <section
      aria-labelledby="health-record-heading"
      className="space-y-5 rounded-2xl border border-slate-200 bg-slate-50 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-start gap-2.5">
          <FolderHeart className="mt-0.5 h-5 w-5 text-teal-700" aria-hidden="true" />
          <div>
            <h3 id="health-record-heading" className="text-lg font-bold text-slate-900">
              {t.healthRecord.title}
            </h3>
            <p className="text-sm text-slate-700">{t.healthRecord.subtitle}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadFacilityReports()}
          disabled={loadingList}
          className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
        >
          <RefreshCw
            className={`h-4 w-4 ${loadingList ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{t.screeningReport.refreshReportCta}</span>
        </button>
      </div>

      {/* Facility Patient UUID Lookup */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[260px] flex-1">
          <label htmlFor={`${fieldId}-pid`} className="block text-xs font-bold text-slate-700">
            {t.healthRecord.selectPatientPrompt}
          </label>
          <input
            id={`${fieldId}-pid`}
            type="text"
            placeholder={t.healthRecord.searchPlaceholder}
            value={patientIdInput}
            onChange={(e) => setPatientIdInput(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900"
          />
        </div>
        <button
          type="button"
          disabled={loadingRecord || !patientIdInput.trim()}
          onClick={() => void openHealthRecord(patientIdInput)}
          className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {loadingRecord && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          <span>
            {loadingRecord ? t.healthRecord.loadingLabel : t.healthRecord.loadRecordCta}
          </span>
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-bold text-red-900"
        >
          {errorMsg}
        </div>
      )}

      {/* Facility Screening Reports Queue */}
      <div className="space-y-2.5">
        <h4 className="text-sm font-bold text-slate-800 uppercase">
          {t.healthRecord.reportsHeading}
        </h4>
        {facilityReports.length === 0 ? (
          <p className="text-sm text-slate-600">{t.healthRecord.emptyReports}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {facilityReports.map((rpt) => (
              <article
                key={rpt.report_id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-teal-900">
                      {rpt.report_code}
                    </span>
                    <ReportStatusBadge status={rpt.report_status} />
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {rpt.patient_info.full_name} ({rpt.patient_info.patient_code})
                  </div>
                  <div className="text-xs text-slate-700">
                    {t.symptomAssessment.riskLabels[rpt.preliminary_result.preliminary_classification]} ·{' '}
                    {formatDate(rpt.generated_at)}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setPatientIdInput(rpt.patient_id);
                    void openHealthRecord(rpt.patient_id);
                  }}
                  className="kiosk-touch-target inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 hover:bg-slate-100"
                >
                  <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                  <span>{t.healthRecord.openReportCta}</span>
                </button>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Selected Patient Chronological Health Record */}
      {selectedRecord && (
        <div className="space-y-5 border-t-2 border-slate-300 pt-5">
          <div className="rounded-xl border border-teal-200 bg-white p-4">
            <div className="text-xs font-bold text-teal-900 uppercase">
              {t.healthRecord.patientCodeFilterLabel}
            </div>
            <div className="mt-1 text-lg font-bold text-slate-900">
              {selectedRecord.patient.full_name} ({selectedRecord.patient.patient_code}) —{' '}
              {selectedRecord.patient.village_location}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Vitals History */}
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h4 className="text-sm font-bold text-slate-800 uppercase">
                {t.healthRecord.vitalsHeading}
              </h4>
              {selectedRecord.vitals_history.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600">{t.healthRecord.emptyVitals}</p>
              ) : (
                <ul className="mt-2 space-y-2 text-xs">
                  {selectedRecord.vitals_history.map((vh) => (
                    <li
                      key={vh.vital_reading_id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-800">
                          {formatDate(vh.measured_at)}
                        </span>
                        <MeasurementClassBadge classification={vh.overall_classification} />
                      </div>
                      <div className="mt-1 font-mono text-slate-700">
                        HR: {vh.heart_rate.value ?? '—'} · SpO2: {vh.spo2.value ?? '—'} · Temp:{' '}
                        {vh.temperature.value ?? '—'} · BP:{' '}
                        {vh.blood_pressure.systolic !== null
                          ? `${vh.blood_pressure.systolic}/${vh.blood_pressure.diastolic}`
                          : 'Unavailable'}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Symptom Assessments History */}
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h4 className="text-sm font-bold text-slate-800 uppercase">
                {t.healthRecord.assessmentsHeading}
              </h4>
              {selectedRecord.symptom_assessments.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600">{t.healthRecord.emptyAssessments}</p>
              ) : (
                <ul className="mt-2 space-y-2 text-xs">
                  {selectedRecord.symptom_assessments.map((sa) => (
                    <li
                      key={sa.symptom_assessment_id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                    >
                      <div className="font-bold text-slate-900">
                        {t.symptomAssessment.riskLabels[sa.risk_category]}
                      </div>
                      <div className="mt-0.5 text-slate-700">
                        {sa.selected_categories
                          .map((c) => t.symptomAssessment.categories[c])
                          .join(', ')}{' '}
                        · {formatDate(sa.assessed_at)}
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-600">
                        {t.symptomAssessment.reviewStatuses[sa.review_status]}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Full Report Inspection + Healthcare Worker Review Form */}
          {inspectedReport && (
            <div className="space-y-4">
              <ReportActions report={inspectedReport} />
              <PatientReportHeader report={inspectedReport} />
              <ReportDisclaimer
                validationStatus={inspectedReport.preliminary_result.rule_validation_status}
              />
              <PatientInformationSection patientInfo={inspectedReport.patient_info} />
              <VitalMeasurementsSection vitals={inspectedReport.vital_measurements} />
              <SymptomSummarySection symptoms={inspectedReport.symptom_summary} />
              <PreliminaryResultSection result={inspectedReport.preliminary_result} />
              <HealthcareReviewSection review={inspectedReport.healthcare_review} />

              <form
                onSubmit={(e) => void handleSaveReportReview(e)}
                className="print-hidden space-y-3 rounded-2xl border-2 border-teal-200 bg-white p-5"
              >
                <h4 className="text-base font-bold text-slate-900">
                  {t.healthRecord.reviewFormTitle}
                </h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={`${fieldId}-rev-status`}
                      className="block text-xs font-bold text-slate-700"
                    >
                      {t.healthRecord.reviewStatusLabel}
                    </label>
                    <select
                      id={`${fieldId}-rev-status`}
                      value={reviewStatus}
                      onChange={(e) => setReviewStatus(e.target.value as ReviewStatus)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                    >
                      {REVIEW_STATUSES.map((opt) => (
                        <option key={opt} value={opt}>
                          {t.symptomAssessment.reviewStatuses[opt]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor={`${fieldId}-rev-followup`}
                      className="block text-xs font-bold text-slate-700"
                    >
                      {t.healthRecord.followUpLabel}
                    </label>
                    <input
                      id={`${fieldId}-rev-followup`}
                      type="text"
                      maxLength={1000}
                      value={followUpRec}
                      onChange={(e) => setFollowUpRec(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor={`${fieldId}-rev-note`}
                    className="block text-xs font-bold text-slate-700"
                  >
                    {t.healthRecord.reviewNoteLabel}
                  </label>
                  <textarea
                    id={`${fieldId}-rev-note`}
                    rows={2}
                    maxLength={1000}
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingReview}
                  className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {savingReview && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  )}
                  <span>
                    {savingReview
                      ? t.healthRecord.savingReviewLabel
                      : t.healthRecord.saveReviewCta}
                  </span>
                </button>

                {reviewSavedNotice && (
                  <p role="status" className="text-xs font-bold text-emerald-800">
                    {t.healthRecord.reviewSavedNotice}
                  </p>
                )}
              </form>

              <DoctorCareGuidanceSection guidances={guidances} />

              {staffRole === 'doctor' && selectedRecord ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const token = adminService.getStoredToken();
                    if (!token || !guidanceText.trim()) return;
                    setGuidanceSavedNotice(false);
                    setErrorMsg(null);
                    void careGuidanceService
                      .createGuidance(
                        {
                          patient_id: selectedRecord.patient.patient_id,
                          report_id: inspectedReport.report_id,
                          clinician_approved: true,
                          approved_recommendation: guidanceText.trim(),
                          medicine_name: medicineName.trim() || null,
                          prescribed_dosage: dosage.trim() || null,
                          prescribed_duration: durationText.trim() || null,
                          allergy_review_completed: allergyChecked,
                          contraindication_review_completed: contraindicationChecked,
                        },
                        token
                      )
                      .then((created) => {
                        setGuidances((prev) => [created, ...prev]);
                        setGuidanceText('');
                        setMedicineName('');
                        setDosage('');
                        setDurationText('');
                        setGuidanceSavedNotice(true);
                      })
                      .catch(() => setErrorMsg(t.healthRecord.loadError));
                  }}
                  className="print-hidden space-y-3 rounded-2xl border-2 border-emerald-200 bg-white p-5"
                >
                  <h4 className="text-base font-bold text-slate-900">
                    {t.careGuidance.doctorFormTitle}
                  </h4>
                  <div>
                    <label
                      htmlFor={`${fieldId}-cg-rec`}
                      className="block text-xs font-bold text-slate-700"
                    >
                      {t.careGuidance.recommendationLabel}
                    </label>
                    <textarea
                      id={`${fieldId}-cg-rec`}
                      rows={2}
                      required
                      value={guidanceText}
                      onChange={(e) => setGuidanceText(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor={`${fieldId}-cg-med`}
                        className="block text-xs font-bold text-slate-700"
                      >
                        {t.careGuidance.medicineLabel}
                      </label>
                      <input
                        id={`${fieldId}-cg-med`}
                        type="text"
                        value={medicineName}
                        onChange={(e) => setMedicineName(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${fieldId}-cg-dosage`}
                        className="block text-xs font-bold text-slate-700"
                      >
                        {t.careGuidance.dosageLabel}
                      </label>
                      <input
                        id={`${fieldId}-cg-dosage`}
                        type="text"
                        value={dosage}
                        onChange={(e) => setDosage(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${fieldId}-cg-dur`}
                        className="block text-xs font-bold text-slate-700"
                      >
                        {t.careGuidance.durationLabel}
                      </label>
                      <input
                        id={`${fieldId}-cg-dur`}
                        type="text"
                        value={durationText}
                        onChange={(e) => setDurationText(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs font-bold text-slate-800">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={allergyChecked}
                        onChange={(e) => setAllergyChecked(e.target.checked)}
                        className="h-4 w-4 accent-emerald-700"
                      />
                      <span>{t.careGuidance.allergyCheckedLabel}</span>
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={contraindicationChecked}
                        onChange={(e) => setContraindicationChecked(e.target.checked)}
                        className="h-4 w-4 accent-emerald-700"
                      />
                      <span>{t.careGuidance.contraindicationCheckedLabel}</span>
                    </label>
                  </div>
                  <button
                    type="submit"
                    className="kiosk-touch-target rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
                  >
                    {t.careGuidance.saveGuidanceCta}
                  </button>
                  {guidanceSavedNotice && (
                    <p role="status" className="text-xs font-bold text-emerald-800">
                      {t.careGuidance.guidanceSavedNotice}
                    </p>
                  )}
                </form>
              ) : (
                <p className="print-hidden text-xs font-semibold text-slate-600">
                  {t.careGuidance.doctorOnlyNotice}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
