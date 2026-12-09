import React from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, CheckCircle2, Globe } from 'lucide-react';
import { useKiosk } from '../context/KioskContext';
import { LANGUAGE_OPTIONS } from '../i18n/translations';
import { ClinicalDisclaimerBanner } from '../components/ui/ClinicalDisclaimerBanner';

export const LanguageScreen: React.FC = () => {
  const { t, language, setLanguage, setActiveScreen } = useKiosk();

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-8"
    >
      <section className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-700 text-white">
            <Globe className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1
              id="main-content"
              tabIndex={-1}
              className="text-2xl font-bold text-slate-900 sm:text-3xl"
            >
              {t.languageScreen.title}
            </h1>
            <p className="mt-1 text-base text-slate-700 sm:text-lg">{t.languageScreen.subtitle}</p>
          </div>
        </div>

        <p className="mt-6 text-base font-semibold text-slate-800">
          {t.languageScreen.selectInstruction}
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {LANGUAGE_OPTIONS.map((opt) => {
            const isSelected = language === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLanguage(opt.code)}
                aria-pressed={isSelected}
                className={`kiosk-touch-target flex flex-col justify-between rounded-2xl border-2 p-6 text-start transition-all ${
                  isSelected
                    ? 'border-teal-700 bg-teal-50 shadow-sm'
                    : 'border-slate-300 bg-white hover:border-teal-600 hover:bg-slate-50'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-2xl font-bold text-slate-900">{opt.nativeName}</span>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-teal-700 px-3 py-1 text-xs font-bold text-white">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        <span>{t.languageScreen.activeLabel}</span>
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-sm font-semibold text-slate-600">
                    {opt.englishName} · {opt.regionLabel}
                  </div>
                </div>

                <p className="mt-5 rounded-xl border border-slate-200 bg-white/90 px-3.5 py-2.5 text-base font-medium text-slate-800">
                  {opt.sampleGreeting}
                </p>
              </button>
            );
          })}
        </div>

        <div className="mt-8 flex flex-col gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:justify-between">
          <button
            type="button"
            onClick={() => setActiveScreen('welcome')}
            className="kiosk-touch-target inline-flex items-center justify-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-5 py-3 text-base font-bold text-slate-900 hover:bg-slate-100"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            <span>{t.languageScreen.continueToWelcome}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveScreen('registration')}
            className="kiosk-touch-target inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-6 py-3 text-base font-bold text-white hover:bg-teal-800"
          >
            <span>{t.languageScreen.continueToRegistration}</span>
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </section>

      <ClinicalDisclaimerBanner />
    </motion.div>
  );
};
