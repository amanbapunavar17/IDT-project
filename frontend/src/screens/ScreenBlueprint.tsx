import React from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, CheckSquare, Clock, WifiOff } from 'lucide-react';
import { useKiosk } from '../context/KioskContext';
import { SCREEN_ORDER } from '../components/layout/KioskNav';
import { ScreenId } from '../types/kiosk';
import { ClinicalDisclaimerBanner } from '../components/ui/ClinicalDisclaimerBanner';

interface ScreenBlueprintProps {
  screenId: Exclude<
    ScreenId,
    | 'welcome'
    | 'language'
    | 'registration'
    | 'dashboard'
    | 'symptoms'
    | 'vitals'
    | 'assessment'
    | 'report'
    | 'admin'
  >;
}

export const ScreenBlueprint: React.FC<ScreenBlueprintProps> = ({ screenId }) => {
  const { t, setActiveScreen, effectiveOnline } = useKiosk();
  const blueprint = t.blueprints[screenId];

  const currentIdx = SCREEN_ORDER.findIndex((s) => s.id === screenId);
  const prevScreen = currentIdx > 0 ? SCREEN_ORDER[currentIdx - 1] : null;
  const nextScreen =
    currentIdx >= 0 && currentIdx < SCREEN_ORDER.length - 1
      ? SCREEN_ORDER[currentIdx + 1]
      : null;

  return (
    <motion.div
      key={screenId}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      <section className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-300 bg-sky-50 px-3.5 py-1 text-sm font-bold text-sky-900">
              <Clock className="h-4 w-4 text-sky-700" aria-hidden="true" />
              <span>{blueprint.milestoneTag}</span>
            </div>

            <h1
              id="main-content"
              tabIndex={-1}
              className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl"
            >
              {blueprint.title}
            </h1>
            <p className="mt-2 max-w-2xl text-base text-slate-700 sm:text-lg">
              {blueprint.subtitle}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800">
            {t.common.foundationStatus}
          </div>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <h2 className="text-lg font-bold text-slate-900">{t.nav[screenId]} — Scope</h2>
            <ul className="mt-3 space-y-2.5">
              {blueprint.plannedCapabilities.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-base text-slate-800">
                  <CheckSquare
                    className="mt-1 h-5 w-5 shrink-0 text-teal-700"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5">
            <div>
              <div className="flex items-center gap-2 text-lg font-bold text-emerald-950">
                <WifiOff className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                <span>{effectiveOnline ? t.common.onlineLabel : t.common.offlineLabel}</span>
              </div>
              <p className="mt-2 text-base leading-relaxed text-slate-800">
                {blueprint.offlineSupportNote}
              </p>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-emerald-200 pt-4">
              {prevScreen ? (
                <button
                  type="button"
                  onClick={() => setActiveScreen(prevScreen.id)}
                  className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-slate-100"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {t.common.previousScreen}: {t.nav[prevScreen.id]}
                  </span>
                </button>
              ) : (
                <span />
              )}

              {nextScreen && (
                <button
                  type="button"
                  onClick={() => setActiveScreen(nextScreen.id)}
                  className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-800"
                >
                  <span>
                    {t.common.nextScreen}: {t.nav[nextScreen.id]}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      <ClinicalDisclaimerBanner />
    </motion.div>
  );
};
