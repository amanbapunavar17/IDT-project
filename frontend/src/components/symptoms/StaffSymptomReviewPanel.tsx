import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, Loader2, RefreshCw } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { adminService } from '../../services/adminService';
import { symptomService } from '../../services/symptomService';
import { ReviewStatus, SymptomAssessmentOut } from '../../types/symptoms';

const REVIEW_STATUS_OPTIONS: ReviewStatus[] = [
  'pending_review',
  'reviewed',
  'referred',
  'follow_up_required',
];

export const StaffSymptomReviewPanel: React.FC = () => {
  const { t, language } = useKiosk();
  const [items, setItems] = useState<SymptomAssessmentOut[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [draftStatuses, setDraftStatuses] = useState<Record<string, ReviewStatus>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const loadAssessments = useCallback(async () => {
    const token = adminService.getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      const list = await symptomService.listFacilityAssessments(token, 25);
      const safeList = Array.isArray(list) ? list : [];
      setItems(safeList);
      const nextStatuses: Record<string, ReviewStatus> = {};
      const nextNotes: Record<string, string> = {};
      for (const entry of safeList) {
        nextStatuses[entry.assessment_id] = entry.review_status;
        nextNotes[entry.assessment_id] = entry.review_note ?? '';
      }
      setDraftStatuses(nextStatuses);
      setDraftNotes(nextNotes);
    } catch {
      // Fail gracefully without blocking admin diagnostics overview
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAssessments();
  }, [loadAssessments]);

  const handleSaveReview = async (assessmentId: string) => {
    const token = adminService.getStoredToken();
    if (!token) return;
    setSavingId(assessmentId);
    setSavedId(null);
    try {
      const updated = await symptomService.reviewAssessment(
        assessmentId,
        draftStatuses[assessmentId] ?? 'reviewed',
        draftNotes[assessmentId]?.trim() || null,
        token
      );
      setItems((prev) =>
        prev.map((item) => (item.assessment_id === updated.assessment_id ? updated : item))
      );
      setSavedId(assessmentId);
    } finally {
      setSavingId(null);
    }
  };

  const formatTime = (iso: string | null): string => {
    if (!iso) return '—';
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
    <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-start gap-2.5">
          <ClipboardCheck className="mt-0.5 h-5 w-5 text-teal-700" aria-hidden="true" />
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {t.symptomAssessment.staffReview.sectionTitle}
            </h3>
            <p className="text-sm text-slate-700">
              {t.symptomAssessment.staffReview.sectionSubtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadAssessments()}
          disabled={loading}
          className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{t.symptomAssessment.staffReview.refreshCta}</span>
        </button>
      </div>

      {items.length === 0 ? (
        <p className="mt-4 text-sm font-medium text-slate-600">
          {t.symptomAssessment.staffReview.emptyList}
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {items.map((item) => {
            const statusVal = draftStatuses[item.assessment_id] ?? item.review_status;
            const noteVal = draftNotes[item.assessment_id] ?? '';
            const isSaving = savingId === item.assessment_id;

            return (
              <article
                key={item.assessment_id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-base font-bold text-slate-900">
                      {t.symptomAssessment.riskLabels[item.risk_category]}
                    </div>
                    <div className="mt-0.5 text-sm text-slate-700">
                      {item.selected_categories
                        .map((c) => t.symptomAssessment.categories[c])
                        .join(', ')}{' '}
                      · {t.symptomAssessment.durations[item.duration_code]} ·{' '}
                      {t.symptomAssessment.severities[item.severity]}
                    </div>
                    <div className="mt-1 font-mono text-xs text-slate-600">
                      {t.symptomAssessment.staffReview.ruleIdsLabel}:{' '}
                      {item.risk_rule_ids.join(', ')} · AI: {item.ai_status} ·{' '}
                      {formatTime(item.created_at)}
                    </div>
                  </div>

                  <span className="rounded-full bg-teal-100 px-3 py-1 text-xs font-bold text-teal-950">
                    {t.symptomAssessment.reviewStatuses[item.review_status]}
                  </span>
                </div>

                {item.reviewed_by_staff_id && (
                  <p className="mt-2 font-mono text-xs text-slate-600">
                    {t.symptomAssessment.staffReview.reviewedByLabel}: {item.reviewed_by_staff_id} (
                    {formatTime(item.reviewed_at)})
                  </p>
                )}

                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor={`status-${item.assessment_id}`}
                      className="block text-xs font-bold text-slate-700"
                    >
                      {t.symptomAssessment.staffReview.statusLabel}
                    </label>
                    <select
                      id={`status-${item.assessment_id}`}
                      value={statusVal}
                      onChange={(e) =>
                        setDraftStatuses((prev) => ({
                          ...prev,
                          [item.assessment_id]: e.target.value as ReviewStatus,
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                    >
                      {REVIEW_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {t.symptomAssessment.reviewStatuses[opt]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor={`note-${item.assessment_id}`}
                      className="block text-xs font-bold text-slate-700"
                    >
                      {t.symptomAssessment.staffReview.noteLabel}
                    </label>
                    <div className="mt-1 flex flex-wrap gap-2">
                      <input
                        id={`note-${item.assessment_id}`}
                        type="text"
                        maxLength={1000}
                        value={noteVal}
                        onChange={(e) =>
                          setDraftNotes((prev) => ({
                            ...prev,
                            [item.assessment_id]: e.target.value,
                          }))
                        }
                        className="min-w-[200px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void handleSaveReview(item.assessment_id)}
                        className="kiosk-touch-target inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                      >
                        {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                        <span>
                          {isSaving
                            ? t.symptomAssessment.staffReview.savingReviewLabel
                            : t.symptomAssessment.staffReview.saveReviewCta}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {savedId === item.assessment_id && (
                  <p role="status" className="mt-2 text-xs font-bold text-emerald-800">
                    {t.symptomAssessment.staffReview.savedNotice}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
