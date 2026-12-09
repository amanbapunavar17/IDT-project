import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';

export const SimulationModeBanner: React.FC = () => {
  const { t } = useKiosk();

  return (
    <div
      role="region"
      aria-label={t.vitalMonitoring.simulationBannerTitle}
      className="kiosk-card rounded-2xl border-2 border-amber-500 bg-amber-50 p-4 sm:p-5"
    >
      <div className="flex items-start gap-3.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <div>
          <p className="text-base font-extrabold tracking-wide text-amber-950 uppercase sm:text-lg">
            {t.vitalMonitoring.simulationBannerTitle}
          </p>
          <p className="mt-1 text-sm leading-relaxed font-medium text-amber-950 sm:text-base">
            {t.vitalMonitoring.simulationBannerBody}
          </p>
        </div>
      </div>
    </div>
  );
};
