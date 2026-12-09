import React from 'react';
import { AlertOctagon, Globe, Wifi, WifiOff } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { AarogyaPodLogo } from '../ui/AarogyaPodLogo';

export const KioskHeader: React.FC = () => {
  const {
    t,
    language,
    activeScreen,
    setActiveScreen,
    classicStepMode,
    effectiveOnline,
    connectivity,
    toggleOfflineOverride,
    openEmergencyDialog,
  } = useKiosk();

  const showDevControls = classicStepMode || activeScreen === 'admin';

  const languageBadge =
    language === 'kn' ? 'ಕನ್ನಡ' : language === 'hi' ? 'हिन्दी' : 'English';

  return (
    <header className="border-b border-slate-200 bg-white shadow-xs">
      <a href="#main-content" className="skip-link visually-hidden">
        {t.common.skipToContent}
      </a>

      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <button
          type="button"
          onClick={() => setActiveScreen('welcome')}
          className="kiosk-touch-target flex items-center gap-3 rounded-xl px-2 py-1 text-start hover:bg-teal-50"
        >
          <AarogyaPodLogo className="h-11 w-11 shrink-0" />
          <div>
            <div className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
              {t.brand.name}
            </div>
            <div className="text-xs font-medium text-slate-600 sm:text-sm">
              {t.brand.stationLabel}
            </div>
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          {/* Connectivity Indicator: Interactive Offline Simulator ONLY in Staff / Classic Diagnostic View */}
          {showDevControls ? (
            <button
              type="button"
              onClick={toggleOfflineOverride}
              aria-pressed={connectivity.overrideMode === 'force-offline'}
              title={t.common.offlineSimulatorToggle}
              className={`kiosk-touch-target inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-colors ${
                effectiveOnline
                  ? 'border-emerald-700/30 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                  : 'border-amber-700/40 bg-amber-50 text-amber-950 hover:bg-amber-100'
              }`}
            >
              {effectiveOnline ? (
                <Wifi className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              ) : (
                <WifiOff className="h-4 w-4 text-amber-800" aria-hidden="true" />
              )}
              <span>{effectiveOnline ? t.common.onlineLabel : t.common.offlineLabel}</span>
              <span className="hidden rounded-md bg-white/80 px-2 py-0.5 text-xs font-medium text-slate-700 md:inline">
                {connectivity.overrideMode === 'force-offline'
                  ? t.common.forcedOfflineLabel
                  : t.common.autoNetworkLabel}
              </span>
            </button>
          ) : (
            <span
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold ${
                effectiveOnline
                  ? 'border-emerald-700/20 bg-emerald-50 text-emerald-900'
                  : 'border-amber-700/30 bg-amber-50 text-amber-950'
              }`}
            >
              {effectiveOnline ? (
                <Wifi className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              ) : (
                <WifiOff className="h-4 w-4 text-amber-800" aria-hidden="true" />
              )}
              <span>{effectiveOnline ? t.common.onlineLabel : t.common.offlineLabel}</span>
            </span>
          )}

          {/* Language Quick Switcher */}
          <button
            type="button"
            onClick={() => setActiveScreen('language')}
            className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100"
          >
            <Globe className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span>
              {t.common.changeLanguage}: {languageBadge}
            </span>
          </button>

          {/* Emergency Button */}
          <button
            type="button"
            onClick={openEmergencyDialog}
            className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white hover:bg-red-800"
          >
            <AlertOctagon className="h-5 w-5" aria-hidden="true" />
            <span>{t.common.emergencyHelp}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
