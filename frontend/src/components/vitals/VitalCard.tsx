import React from 'react';
import { useKiosk } from '../../context/KioskContext';

interface VitalCardProps {
  title: string;
  valueDisplay: string;
  unit?: string;
  statusLabel: string;
  hint: string;
  isSimulated: boolean;
  isAvailable: boolean;
  icon: React.ReactNode;
}

export const VitalCard: React.FC<VitalCardProps> = ({
  title,
  valueDisplay,
  unit,
  statusLabel,
  hint,
  isSimulated,
  isAvailable,
  icon,
}) => {
  const { t } = useKiosk();

  return (
    <article
      className={`kiosk-card flex flex-col justify-between rounded-2xl border-2 p-5 shadow-xs ${
        isAvailable ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              {icon}
            </div>
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
          </div>

          {isSimulated && (
            <span className="rounded-md border border-amber-400 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-950">
              {t.vitalMonitoring.simulatedBadge}
            </span>
          )}
        </div>

        <div className="mt-4 flex items-baseline gap-2">
          <span
            className={`font-bold tracking-tight ${
              isAvailable ? 'text-3xl text-slate-900 sm:text-4xl' : 'text-xl text-slate-600'
            }`}
          >
            {valueDisplay}
          </span>
          {unit && isAvailable && (
            <span className="text-lg font-semibold text-slate-600">{unit}</span>
          )}
        </div>
      </div>

      <div className="mt-4 border-t border-slate-200 pt-3">
        <div className="text-xs font-bold text-teal-900 uppercase">{statusLabel}</div>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{hint}</p>
      </div>
    </article>
  );
};
