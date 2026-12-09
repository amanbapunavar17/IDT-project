import React from 'react';
import { User } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { LANGUAGE_OPTIONS } from '../../i18n/translations';
import { ReportPatientInfo } from '../../types/reports';
import { GenderOption } from '../../types/patient';

interface PatientInformationSectionProps {
  patientInfo: ReportPatientInfo;
}

export const PatientInformationSection: React.FC<PatientInformationSectionProps> = ({
  patientInfo,
}) => {
  const { t } = useKiosk();

  const langLabel =
    LANGUAGE_OPTIONS.find((opt) => opt.code === patientInfo.preferred_language)?.nativeName ??
    patientInfo.preferred_language;

  const genderLabel =
    t.registrationForm.genderOptions[patientInfo.gender as GenderOption] ?? patientInfo.gender;

  return (
    <section
      aria-labelledby="report-patient-info-heading"
      className="report-print-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
        <User className="h-5 w-5 text-teal-700" aria-hidden="true" />
        <h2 id="report-patient-info-heading" className="text-lg font-bold text-slate-900">
          {t.screeningReport.sections.patientTitle}
        </h2>
      </div>

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <dt className="text-xs font-semibold text-slate-600">
            {t.screeningReport.sections.patientName}
          </dt>
          <dd className="mt-0.5 text-base font-bold text-slate-900">{patientInfo.full_name}</dd>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <dt className="text-xs font-semibold text-slate-600">
            {t.screeningReport.sections.patientCode}
          </dt>
          <dd className="mt-0.5 font-mono text-base font-bold text-teal-900">
            {patientInfo.patient_code}
          </dd>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <dt className="text-xs font-semibold text-slate-600">
            {t.screeningReport.sections.age} &amp; {t.screeningReport.sections.gender}
          </dt>
          <dd className="mt-0.5 font-semibold text-slate-900">
            {patientInfo.age_years !== null
              ? `${patientInfo.age_years} ${t.patientDashboard.yearsSuffix}`
              : patientInfo.date_of_birth ?? '—'}{' '}
            · {genderLabel}
          </dd>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <dt className="text-xs font-semibold text-slate-600">
            {t.screeningReport.sections.village}
          </dt>
          <dd className="mt-0.5 font-semibold text-slate-900">{patientInfo.village_location}</dd>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <dt className="text-xs font-semibold text-slate-600">
            {t.screeningReport.sections.preferredLanguage}
          </dt>
          <dd className="mt-0.5 font-semibold text-slate-900">{langLabel}</dd>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <dt className="text-xs font-semibold text-slate-600">
            {t.screeningReport.sections.screeningDate}
          </dt>
          <dd className="mt-0.5 font-mono font-semibold text-slate-900">
            {patientInfo.screening_date}
          </dd>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
          <dt className="text-xs font-semibold text-slate-600">
            {t.screeningReport.sections.screeningTime}
          </dt>
          <dd className="mt-0.5 font-mono font-semibold text-slate-900">
            {patientInfo.screening_time}
          </dd>
        </div>
      </dl>
    </section>
  );
};
