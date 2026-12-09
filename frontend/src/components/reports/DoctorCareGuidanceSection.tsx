import React from 'react';
import { CheckCircle2, Info, ShieldCheck, Stethoscope } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { DoctorCareGuidanceOut } from '../../types/careGuidance';

interface DoctorCareGuidanceSectionProps {
  guidances: DoctorCareGuidanceOut[];
}

export const DoctorCareGuidanceSection: React.FC<DoctorCareGuidanceSectionProps> = ({
  guidances,
}) => {
  const { t } = useKiosk();

  return (
    <section
      aria-labelledby="care-guidance-heading"
      className="report-print-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <Stethoscope className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <h2 id="care-guidance-heading" className="text-lg font-bold text-slate-900">
            {t.careGuidance.sectionTitle}
          </h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t.careGuidance.readOnlyPatientNotice}</span>
        </span>
      </div>

      {guidances.length === 0 ? (
        <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm font-semibold text-slate-700">
          {t.careGuidance.noGuidanceNotice}
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {guidances.map((item) => (
            <article
              key={item.guidance_id}
              className="space-y-2 rounded-xl border-2 border-emerald-300 bg-emerald-50/70 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-800 px-3 py-1 text-xs font-bold text-white">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.careGuidance.doctorApprovedBadge}</span>
                </span>
                <span className="text-xs font-bold text-slate-700">
                  {t.careGuidance.clinicianLabel}: {item.clinician_name}
                </span>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-600">
                  {t.careGuidance.recommendationLabel}
                </div>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  {item.approved_recommendation}
                </p>
              </div>

              {item.medicine_name && (
                <dl className="grid gap-2 rounded-lg border border-emerald-200 bg-white p-3 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs font-semibold text-slate-600">
                      {t.careGuidance.medicineLabel}
                    </dt>
                    <dd className="font-bold text-slate-900">{item.medicine_name}</dd>
                  </div>
                  {item.prescribed_dosage && (
                    <div>
                      <dt className="text-xs font-semibold text-slate-600">
                        {t.careGuidance.dosageLabel}
                      </dt>
                      <dd className="font-semibold text-slate-900">{item.prescribed_dosage}</dd>
                    </div>
                  )}
                  {item.prescribed_duration && (
                    <div>
                      <dt className="text-xs font-semibold text-slate-600">
                        {t.careGuidance.durationLabel}
                      </dt>
                      <dd className="font-semibold text-slate-900">{item.prescribed_duration}</dd>
                    </div>
                  )}
                </dl>
              )}

              {item.allergy_review_completed && item.contraindication_review_completed && (
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <span>{t.careGuidance.safetyVerifiedNote}</span>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
