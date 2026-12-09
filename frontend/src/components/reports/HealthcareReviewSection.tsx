import React from 'react';
import { Clock, ShieldCheck } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { ReportReviewSection } from '../../types/reports';

interface HealthcareReviewSectionProps {
  review: ReportReviewSection;
}

export const HealthcareReviewSection: React.FC<HealthcareReviewSectionProps> = ({ review }) => {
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

  const isReviewed = Boolean(review.reviewed_by_staff_id || review.review_status !== 'pending_review');

  return (
    <section
      aria-labelledby="report-review-heading"
      className="report-print-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          {isReviewed ? (
            <ShieldCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          ) : (
            <Clock className="h-5 w-5 text-amber-700" aria-hidden="true" />
          )}
          <h2 id="report-review-heading" className="text-lg font-bold text-slate-900">
            {t.screeningReport.sections.reviewTitle}
          </h2>
        </div>

        <span
          className={`rounded-full px-3 py-1 text-xs font-bold ${
            isReviewed ? 'bg-emerald-100 text-emerald-950' : 'bg-slate-200 text-slate-900'
          }`}
        >
          {t.symptomAssessment.reviewStatuses[review.review_status]}
        </span>
      </div>

      {!isReviewed ? (
        <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm font-bold text-slate-800">
          {t.screeningReport.sections.unreviewedNotice}
        </p>
      ) : (
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-600">
              {t.screeningReport.sections.reviewedByLabel}
            </dt>
            <dd className="mt-0.5 font-bold text-slate-900">
              {review.reviewed_by_name ?? review.reviewed_by_staff_id ?? '—'}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-600">
              {t.screeningReport.sections.reviewedAtLabel}
            </dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {formatTime(review.reviewed_at)}
            </dd>
          </div>
          {review.review_note && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
              <dt className="text-xs font-semibold text-slate-600">
                {t.screeningReport.sections.commentsLabel}
              </dt>
              <dd className="mt-0.5 text-slate-900">{review.review_note}</dd>
            </div>
          )}
          {review.follow_up_recommendation && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
              <dt className="text-xs font-semibold text-slate-600">
                {t.screeningReport.sections.followUpLabel}
              </dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {review.follow_up_recommendation}
              </dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
};
