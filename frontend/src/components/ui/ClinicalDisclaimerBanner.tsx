import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';

export const ClinicalDisclaimerBanner: React.FC = () => {
  const { t } = useKiosk();

  return (
    <aside
      aria-label={t.common.safetyDisclaimerTitle}
      className="kiosk-card rounded-2xl border border-sky-300 bg-sky-50/80 p-4 sm:p-5"
    >
      <div className="flex items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-700 text-white">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {t.common.safetyDisclaimerTitle}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-800 sm:text-base">
            {t.common.safetyDisclaimerBody}
          </p>
        </div>
      </div>
    </aside>
  );
};
