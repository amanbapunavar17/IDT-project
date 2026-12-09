import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { TRANSLATIONS, TranslationDictionary } from '../i18n/translations';
import { patientService } from '../services/patientService';
import { localCameraService } from '../services/camera/cameraService';
import { CameraConnectionStatus } from '../services/camera/cameraTypes';
import {
  coordinatedSpeechRecognitionProvider,
  defaultSpeechRecognitionProvider,
} from '../services/voice/speechRecognitionService';
import {
  coordinatedSpeechSynthesisProvider,
  defaultSpeechSynthesisProvider,
} from '../services/voice/speechSynthesisService';
import { ConnectivityState, LanguageCode, ScreenId } from '../types/kiosk';
import { PatientRecord } from '../types/patient';
import { ScreeningReportOut } from '../types/reports';
import { SymptomAssessmentOut } from '../types/symptoms';

const LANGUAGE_STORAGE_KEY = 'aarogyapod.dev.language.v1';
const SCREEN_SESSION_KEY = 'aarogyapod.dev.active_screen.v1';
const CLASSIC_MODE_SESSION_KEY = 'aarogyapod.dev.classic_step_mode.v1';

const VALID_LANGUAGES: LanguageCode[] = ['en', 'kn', 'hi'];
const VALID_SCREENS: ScreenId[] = [
  'welcome',
  'language',
  'registration',
  'dashboard',
  'symptoms',
  'vitals',
  'assessment',
  'report',
  'consultation',
  'admin',
];

function readInitialLanguage(): LanguageCode {
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY) as LanguageCode | null;
    if (saved && VALID_LANGUAGES.includes(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage read restrictions
  }
  return 'en';
}

function readInitialScreen(): ScreenId {
  try {
    const saved = window.sessionStorage.getItem(SCREEN_SESSION_KEY) as ScreenId | null;
    if (saved && VALID_SCREENS.includes(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage read restrictions
  }
  return 'welcome';
}

function readInitialClassicMode(): boolean {
  try {
    return window.sessionStorage.getItem(CLASSIC_MODE_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

interface KioskContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: TranslationDictionary;
  activeScreen: ScreenId;
  setActiveScreen: (screen: ScreenId) => void;
  connectivity: ConnectivityState;
  effectiveOnline: boolean;
  toggleOfflineOverride: () => void;
  emergencyOpen: boolean;
  openEmergencyDialog: () => void;
  closeEmergencyDialog: () => void;
  lastEmergencyAckAt: string | null;
  acknowledgeEmergencyPreview: () => void;
  activePatient: PatientRecord | null;
  isRestoringPatient: boolean;
  patientRestoreError: string | null;
  selectActivePatient: (patient: PatientRecord) => void;
  clearActivePatient: () => void;
  lastSymptomAssessment: SymptomAssessmentOut | null;
  setLastSymptomAssessment: (assessment: SymptomAssessmentOut | null) => void;
  lastScreeningReport: ScreeningReportOut | null;
  setLastScreeningReport: (report: ScreeningReportOut | null) => void;
  classicStepMode: boolean;
  setClassicStepMode: (enabled: boolean) => void;
  cameraEnabled: boolean;
  cameraStatus: CameraConnectionStatus;
  cameraStream: MediaStream | null;
  enableCameraPresence: () => Promise<boolean>;
  disableCameraPresence: () => void;
}

const KioskContext = createContext<KioskContextValue | null>(null);

export const KioskProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<LanguageCode>(readInitialLanguage);
  const [activeScreen, setActiveScreenState] = useState<ScreenId>(readInitialScreen);
  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [overrideMode, setOverrideMode] = useState<'auto' | 'force-offline'>('auto');
  const [lastCheckedAt, setLastCheckedAt] = useState<string>(() => new Date().toISOString());
  const [emergencyOpen, setEmergencyOpen] = useState<boolean>(false);
  const [lastEmergencyAckAt, setLastEmergencyAckAt] = useState<string | null>(null);

  const [activePatient, setActivePatient] = useState<PatientRecord | null>(null);
  const [isRestoringPatient, setIsRestoringPatient] = useState<boolean>(true);
  const [patientRestoreError, setPatientRestoreError] = useState<string | null>(null);
  const [lastSymptomAssessment, setLastSymptomAssessment] = useState<SymptomAssessmentOut | null>(null);
  const [lastScreeningReport, setLastScreeningReport] = useState<ScreeningReportOut | null>(null);
  const [classicStepMode, setClassicStepMode] = useState<boolean>(readInitialClassicMode);
  const [cameraEnabled, setCameraEnabled] = useState<boolean>(false);
  const [cameraStatus, setCameraStatus] = useState<CameraConnectionStatus>('idle');
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);

  useEffect(() => {
    const handleOnline = () => {
      setBrowserOnline(true);
      setLastCheckedAt(new Date().toISOString());
    };
    const handleOffline = () => {
      setBrowserOnline(false);
      setLastCheckedAt(new Date().toISOString());
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Restore active patient from modular patientService on initial mount / page refresh
  useEffect(() => {
    let cancelled = false;
    async function restoreSession() {
      setIsRestoringPatient(true);
      setPatientRestoreError(null);
      try {
        const savedId = patientService.getActivePatientId();
        if (savedId) {
          const found = await patientService.getPatientById(savedId);
          if (!cancelled) {
            setActivePatient(found);
            if (!found) {
              patientService.setActivePatientId(null);
            }
          }
        }
      } catch (err) {
        if (!cancelled) {
          setPatientRestoreError(
            err instanceof Error ? err.message : 'Unable to restore active patient session.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsRestoringPatient(false);
        }
      }
    }
    restoreSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const setLanguage = (lang: LanguageCode) => {
    setLanguageState(lang);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {
      // Ignore storage write error
    }
  };

  const setActiveScreen = (screen: ScreenId) => {
    setActiveScreenState(screen);
    try {
      window.sessionStorage.setItem(SCREEN_SESSION_KEY, screen);
    } catch {
      // Ignore storage write error
    }
  };

  const selectActivePatient = (patient: PatientRecord) => {
    setActivePatient(patient);
    setLastSymptomAssessment((prev) => (prev?.patient_id === patient.id ? prev : null));
    setLastScreeningReport((prev) => (prev?.patient_id === patient.id ? prev : null));
    patientService.setActivePatientId(patient.id);
    setLanguage(patient.preferredLanguage);
  };

  const disableCameraPresence = () => {
    localCameraService.stopCamera('paused');
    setCameraStream(null);
    setCameraEnabled(false);
    setCameraStatus('paused');
  };

  const enableCameraPresence = async (): Promise<boolean> => {
    setCameraEnabled(true);
    const stream = await localCameraService.startCamera({
      onStatusChange: (status) => setCameraStatus(status),
      onDisconnected: () => {
        setCameraStream(null);
        setCameraEnabled(false);
        setCameraStatus('disconnected');
      },
    });
    setCameraStream(stream);
    if (!stream) {
      setCameraEnabled(false);
      return false;
    }
    return true;
  };

  const clearActivePatient = () => {
    defaultSpeechRecognitionProvider.cancelListening();
    coordinatedSpeechRecognitionProvider.cancelListening();
    defaultSpeechSynthesisProvider.stop();
    coordinatedSpeechSynthesisProvider.stop();
    setActivePatient(null);
    setLastSymptomAssessment(null);
    setLastScreeningReport(null);
    patientService.setActivePatientId(null);
  };

  const t = TRANSLATIONS[language];

  // Keep <html lang> and <title> synchronized with active language and screen
  useEffect(() => {
    document.documentElement.lang = language;
    const screenLabel = t.nav[activeScreen];
    document.title = `${screenLabel} | ${t.brand.name}`;
  }, [language, activeScreen, t]);

  const effectiveOnline = overrideMode === 'force-offline' ? false : browserOnline;

  const value = useMemo<KioskContextValue>(
    () => ({
      language,
      setLanguage,
      t,
      activeScreen,
      setActiveScreen,
      connectivity: {
        isOnline: browserOnline,
        lastCheckedAt,
        overrideMode,
      },
      effectiveOnline,
      toggleOfflineOverride: () => {
        setOverrideMode((prev) => (prev === 'auto' ? 'force-offline' : 'auto'));
        setLastCheckedAt(new Date().toISOString());
      },
      emergencyOpen,
      openEmergencyDialog: () => setEmergencyOpen(true),
      closeEmergencyDialog: () => setEmergencyOpen(false),
      lastEmergencyAckAt,
      acknowledgeEmergencyPreview: () => setLastEmergencyAckAt(new Date().toISOString()),
      activePatient,
      isRestoringPatient,
      patientRestoreError,
      selectActivePatient,
      clearActivePatient,
      lastSymptomAssessment,
      setLastSymptomAssessment,
      lastScreeningReport,
      setLastScreeningReport,
      classicStepMode,
      setClassicStepMode,
      cameraEnabled,
      cameraStatus,
      cameraStream,
      enableCameraPresence,
      disableCameraPresence,
    }),
    [
      language,
      t,
      activeScreen,
      browserOnline,
      lastCheckedAt,
      overrideMode,
      effectiveOnline,
      emergencyOpen,
      lastEmergencyAckAt,
      activePatient,
      isRestoringPatient,
      patientRestoreError,
      lastSymptomAssessment,
      lastScreeningReport,
      classicStepMode,
      cameraEnabled,
      cameraStatus,
      cameraStream,
    ]
  );

  return <KioskContext.Provider value={value}>{children}</KioskContext.Provider>;
};

export function useKiosk(): KioskContextValue {
  const ctx = useContext(KioskContext);
  if (!ctx) {
    throw new Error('useKiosk must be used inside KioskProvider');
  }
  return ctx;
}
