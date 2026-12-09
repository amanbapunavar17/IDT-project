import React from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  Globe,
  HeartPulse,
  Languages,
  ShieldPlus,
  WifiOff,
} from 'lucide-react';
import { useKiosk } from '../context/KioskContext';
import { LANGUAGE_OPTIONS } from '../i18n/translations';
import { ClinicalDisclaimerBanner } from '../components/ui/ClinicalDisclaimerBanner';

export const WelcomeScreen: React.FC = () => {
  const { t, language, setLanguage, setActiveScreen } = useKiosk();

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-8"
    >
      {/* Hero Kiosk Card */}
      <section className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-4 py-1.5 text-sm font-bold text-teal-900">
              <HeartPulse className="h-4 w-4 text-teal-700" aria-hidden="true" />
              <span>{t.welcome.badge}</span>
            </div>

            <h1
              id="main-content"
              tabIndex={-1}
              className="font-bold tracking-tight text-slate-900"
              style={{ fontSize: 'clamp(1.75rem, 1.25rem + 1.8vw, 2.75rem)', lineHeight: 1.2 }}
            >
              {t.welcome.headline}
            </h1>

            <p className="max-w-2xl text-lg leading-relaxed text-slate-700">
              {t.welcome.subheadline}
            </p>

            {/* Primary Touch-Friendly Actions */}
            <div className="flex flex-col gap-3.5 pt-2 sm:flex-row sm:flex-wrap">
              <button
                type="button"
                onClick={() => setActiveScreen('registration')}
                className="kiosk-touch-target inline-flex items-center justify-center gap-3 rounded-2xl bg-teal-700 px-7 py-4 text-lg font-bold text-white shadow-xs transition-colors hover:bg-teal-800"
              >
                <ShieldPlus className="h-6 w-6 shrink-0" aria-hidden="true" />
                <span>{t.welcome.startScreeningCta}</span>
                <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setActiveScreen('language')}
                className="kiosk-touch-target inline-flex items-center justify-center gap-3 rounded-2xl border-2 border-teal-700 bg-white px-6 py-4 text-base font-bold text-teal-900 transition-colors hover:bg-teal-50"
              >
                <Globe className="h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
                <span>{t.welcome.selectLanguageCta}</span>
              </button>
            </div>

            <div className="flex items-center gap-2.5 pt-1 text-sm font-semibold text-emerald-900">
              <WifiOff className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>{t.welcome.offlineReadyNote}</span>
            </div>
          </div>

          {/* Instant Quick Language Tiles on Welcome Screen */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 lg:col-span-4">
            <div className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Languages className="h-5 w-5 text-teal-700" aria-hidden="true" />
              <h2>{t.common.changeLanguage}</h2>
            </div>

            <div className="mt-4 space-y-2.5">
              {LANGUAGE_OPTIONS.map((opt) => {
                const isSelected = language === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => setLanguage(opt.code)}
                    aria-pressed={isSelected}
                    className={`kiosk-touch-target flex w-full items-center justify-between rounded-xl border-2 px-4 py-3 text-start transition-colors ${
                      isSelected
                        ? 'border-teal-700 bg-teal-50 text-teal-950'
                        : 'border-slate-300 bg-white text-slate-900 hover:border-teal-600'
                    }`}
                  >
                    <div>
                      <div className="text-lg font-bold">{opt.nativeName}</div>
                      <div className="text-xs font-medium text-slate-600">
                        {opt.englishName} · {opt.regionLabel}
                      </div>
                    </div>
                    {isSelected && (
                      <CheckCircle2 className="h-6 w-6 shrink-0 text-teal-700" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 3-Step Screening Flow Guide */}
      <section aria-labelledby="quick-steps-heading" className="space-y-4">
        <h2 id="quick-steps-heading" className="text-xl font-bold text-slate-900 sm:text-2xl">
          {t.welcome.quickStepsTitle}
        </h2>

        <div className="grid gap-4 md:grid-cols-3">
          {t.welcome.steps.map((step, index) => (
            <div
              key={index}
              className="kiosk-card rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
            >
              <h3 className="text-lg font-bold text-teal-900">{step.title}</h3>
              <p className="mt-2 text-base leading-relaxed text-slate-700">{step.description}</p>
            </div>
          ))}
        </div>
      </section>

      <ClinicalDisclaimerBanner />
    </motion.div>
  );
};
