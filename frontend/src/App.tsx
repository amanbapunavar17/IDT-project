import React from 'react';
import { MotionConfig } from 'framer-motion';
import { Lock } from 'lucide-react';
import { KioskProvider, useKiosk } from './context/KioskContext';
import { KioskHeader } from './components/layout/KioskHeader';
import { KioskNav } from './components/layout/KioskNav';
import { EmergencyDialog } from './components/ui/EmergencyDialog';
import { VoiceKioskScreen } from './screens/VoiceKioskScreen';
import { WelcomeScreen } from './screens/WelcomeScreen';
import { LanguageScreen } from './screens/LanguageScreen';
import { RegistrationScreen } from './screens/RegistrationScreen';
import { PatientDashboardScreen } from './screens/PatientDashboardScreen';
import { SymptomAssessmentScreen } from './screens/SymptomAssessmentScreen';
import { ScreeningReportScreen } from './screens/ScreeningReportScreen';
import { VitalMonitoringScreen } from './screens/VitalMonitoringScreen';
import { AdminDashboardScreen } from './screens/AdminDashboardScreen';
import { ScreenBlueprint } from './screens/ScreenBlueprint';

const KioskViewport: React.FC = () => {
  const { activeScreen, setActiveScreen, classicStepMode, setClassicStepMode, t } = useKiosk();

  const renderScreen = () => {
    if (activeScreen === 'welcome') {
      return classicStepMode ? <WelcomeScreen /> : <VoiceKioskScreen />;
    }
    if (activeScreen === 'language') {
      return <LanguageScreen />;
    }
    if (activeScreen === 'registration') {
      return <RegistrationScreen />;
    }
    if (activeScreen === 'dashboard') {
      return <PatientDashboardScreen />;
    }
    if (activeScreen === 'symptoms') {
      return <SymptomAssessmentScreen initialView="wizard" />;
    }
    if (activeScreen === 'vitals') {
      return <VitalMonitoringScreen />;
    }
    if (activeScreen === 'assessment') {
      return <SymptomAssessmentScreen initialView="summary" />;
    }
    if (activeScreen === 'report') {
      return <ScreeningReportScreen />;
    }
    if (activeScreen === 'admin') {
      return <AdminDashboardScreen />;
    }
    return <ScreenBlueprint screenId={activeScreen} />;
  };

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 text-slate-900">
      <KioskHeader />
      {classicStepMode && <KioskNav />}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {(activeScreen === 'admin' || classicStepMode) && (
          <div className="print-hidden mb-4 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setClassicStepMode(false);
                setActiveScreen('welcome');
              }}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border border-teal-700 bg-white px-4 py-2 text-xs font-bold text-teal-900 hover:bg-teal-50"
            >
              <span>{t.voiceKiosk.returnToAssistantCta}</span>
            </button>
          </div>
        )}
        {renderScreen()}
      </main>

      <footer className="print-hidden border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-slate-600 sm:px-6 sm:text-sm">
          <span className="font-semibold text-slate-800">
            {t.brand.name} — {t.brand.tagline}
          </span>
          <div className="flex items-center gap-4">
            <span>{t.common.footerStatus}</span>
            {!classicStepMode && (
              <button
                type="button"
                aria-label={t.nav.admin}
                onClick={() => setActiveScreen('admin')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-slate-300 hover:text-slate-900"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.voiceKiosk.staffAccessCta}</span>
              </button>
            )}
          </div>
        </div>
      </footer>

      <EmergencyDialog />
    </div>
  );
};

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <KioskProvider>
        <KioskViewport />
      </KioskProvider>
    </MotionConfig>
  );
}

export default App;
