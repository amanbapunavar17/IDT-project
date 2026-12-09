import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Camera,
  CheckCircle2,
  Mic,
  RefreshCw,
  ShieldCheck,
  Volume2,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { LANGUAGE_OPTIONS } from '../../i18n/translations';
import { vitalsService } from '../../services/vitalsService';
import { DeviceStatusInfo } from '../../types/vitals';
import { kioskAudioActivation } from '../../services/voice/audioActivationService';
import { defaultSpeechSynthesisProvider } from '../../services/voice/speechSynthesisService';
import {
  detectVoiceCapabilities,
  requestMicrophoneWarmup,
} from '../../services/voice/voiceCapabilityService';
import { VoiceCapabilities, languageToVoiceLocale } from '../../services/voice/voiceTypes';

interface StaffKioskSetupPanelProps {
  onOpenClassicScreens?: () => void;
}

export const StaffKioskSetupPanel: React.FC<StaffKioskSetupPanelProps> = ({
  onOpenClassicScreens,
}) => {
  const {
    t,
    language,
    effectiveOnline,
    connectivity,
    toggleOfflineOverride,
    clearActivePatient,
    cameraEnabled,
    cameraStatus,
    enableCameraPresence,
    disableCameraPresence,
  } = useKiosk();

  const [audioActivated, setAudioActivated] = useState<boolean>(() =>
    kioskAudioActivation.isActivated()
  );
  const [micVerified, setMicVerified] = useState<boolean>(false);
  const [micTestError, setMicTestError] = useState<string | null>(null);
  const [voiceCaps, setVoiceCaps] = useState<VoiceCapabilities | null>(null);
  const [deviceStatus, setDeviceStatus] = useState<DeviceStatusInfo | null>(null);
  const [speakerMsg, setSpeakerMsg] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<boolean>(false);

  const loadDiagnostics = useCallback(async () => {
    const [vc, dev] = await Promise.all([
      detectVoiceCapabilities(language, effectiveOnline),
      vitalsService.getDeviceStatus().catch(() => null),
    ]);
    setVoiceCaps(vc);
    setDeviceStatus(dev);
    setAudioActivated(kioskAudioActivation.isActivated());
  }, [language, effectiveOnline]);

  useEffect(() => {
    void loadDiagnostics();
  }, [loadDiagnostics]);

  const handleActivateAudio = async () => {
    const ok = await kioskAudioActivation.activateFromUserGesture();
    setAudioActivated(ok);
    await loadDiagnostics();
  };

  const handleMicTest = async () => {
    setMicTestError(null);
    const res = await requestMicrophoneWarmup();
    if (res.granted) {
      setMicVerified(true);
    } else {
      setMicVerified(false);
      setMicTestError(res.errorCode ?? 'PERMISSION_DENIED');
    }
    await loadDiagnostics();
  };

  const handleTestSpeaker = (langCode: 'en' | 'kn' | 'hi') => {
    setSpeakerMsg(null);
    const opt = LANGUAGE_OPTIONS.find((o) => o.code === langCode);
    const locale = languageToVoiceLocale(langCode);
    const sample = opt?.sampleGreeting ?? 'Hello from AarogyaPod.';
    defaultSpeechSynthesisProvider.speak(sample, locale, {
      onStart: () => setSpeakerMsg(`Playing ${locale}`),
      onEnd: () => setSpeakerMsg(`Completed ${locale}`),
      onError: (code) => setSpeakerMsg(`${locale}: ${code}`),
    });
  };

  const handleForceResetSession = () => {
    clearActivePatient();
    setResetNotice(true);
  };

  return (
    <section
      aria-labelledby="staff-kiosk-setup-heading"
      className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-start gap-3">
          <Wrench className="mt-1 h-6 w-6 text-teal-700" aria-hidden="true" />
          <div>
            <h2 id="staff-kiosk-setup-heading" className="text-xl font-bold text-slate-900">
              {t.staffSetup.title}
            </h2>
            <p className="mt-1 text-sm text-slate-700">{t.staffSetup.subtitle}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadDiagnostics()}
          className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>{t.adminDashboard.refreshStatusCta}</span>
        </button>
      </div>

      {/* 1. Audio & Mic Activation */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900">{t.staffSetup.audioSectionTitle}</h3>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              audioActivated
                ? 'bg-emerald-100 text-emerald-950'
                : 'bg-amber-100 text-amber-950'
            }`}
          >
            {audioActivated
              ? t.staffSetup.audioActiveBadge
              : t.staffSetup.audioNotActivatedBadge}
          </span>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void handleActivateAudio()}
            className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-bold text-white hover:bg-teal-800"
          >
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            <span>{t.staffSetup.activateAudioCta}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleMicTest()}
            className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border-2 border-teal-700 bg-white px-5 py-3 text-sm font-bold text-teal-900 hover:bg-teal-50"
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
            <span>{t.staffSetup.micTestCta}</span>
          </button>

          {micVerified && (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-100 px-3 py-2 text-xs font-bold text-emerald-950">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>{t.staffSetup.micWorkingBadge}</span>
            </span>
          )}
        </div>

        {micTestError && (
          <p className="text-xs font-bold text-red-800">Mic check error: {micTestError}</p>
        )}
      </div>

      {/* 2. Local Camera Presence Sensor */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900">{t.staffSetup.cameraSectionTitle}</h3>
          <span className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-bold text-slate-800">
            Status: {cameraStatus}
          </span>
        </div>

        <p className="flex items-start gap-2 text-xs font-medium text-slate-700">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{t.staffSetup.cameraPrivacyDisclosure}</span>
        </p>

        <div className="flex flex-wrap gap-3">
          {!cameraEnabled ? (
            <button
              type="button"
              onClick={() => void enableCameraPresence()}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-bold text-white hover:bg-teal-800"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>{t.staffSetup.enableCameraCta}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={disableCameraPresence}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-5 py-3 text-sm font-bold text-red-900 hover:bg-red-100"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>{t.staffSetup.disableCameraCta}</span>
            </button>
          )}
        </div>
      </div>

      {/* 3. Language Speech & TTS Availability Matrix */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
        <h3 className="text-base font-bold text-slate-900">{t.staffSetup.voiceAvailabilityTitle}</h3>

        <div className="grid gap-3 md:grid-cols-3">
          {LANGUAGE_OPTIONS.map((opt) => {
            const locale = languageToVoiceLocale(opt.code);
            const info = voiceCaps?.perLocaleTts[locale];
            return (
              <div
                key={opt.code}
                className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3.5"
              >
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {opt.nativeName} ({locale})
                  </div>
                  <div className="mt-1 text-xs font-semibold text-slate-700">
                    {info?.ttsAvailable
                      ? `${t.staffSetup.voiceAvailableLabel}: ${info.voiceName ?? ''}`
                      : t.staffSetup.voiceMissingLabel}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleTestSpeaker(opt.code)}
                  className="kiosk-touch-target inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 hover:bg-slate-100"
                >
                  <Volume2 className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                  <span>{t.staffSetup.speakerTestCta}</span>
                </button>
              </div>
            );
          })}
        </div>

        {speakerMsg && (
          <p role="status" className="text-xs font-bold text-teal-900">
            {speakerMsg}
          </p>
        )}
      </div>

      {/* 4. Developer Offline Simulator, Sensor Connection, Session Reset & Fallback Views */}
      <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4">
        <button
          type="button"
          onClick={toggleOfflineOverride}
          aria-pressed={connectivity.overrideMode === 'force-offline'}
          className={`kiosk-touch-target inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold ${
            effectiveOnline
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
              : 'border-amber-400 bg-amber-50 text-amber-950'
          }`}
        >
          {effectiveOnline ? (
            <Wifi className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          ) : (
            <WifiOff className="h-4 w-4 text-amber-800" aria-hidden="true" />
          )}
          <span>
            {effectiveOnline ? t.common.onlineLabel : t.common.offlineLabel} (
            {connectivity.overrideMode === 'force-offline'
              ? t.common.forcedOfflineLabel
              : t.common.autoNetworkLabel}
            )
          </span>
        </button>

        <span className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-800">
          <Activity className="h-4 w-4 text-teal-700" aria-hidden="true" />
          <span>
            Sensor: {deviceStatus ? `${deviceStatus.provider_type} (${deviceStatus.connection_status})` : 'Checking...'}
          </span>
        </span>

        <button
          type="button"
          onClick={handleForceResetSession}
          className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-950 hover:bg-amber-100"
        >
          <span>{t.staffSetup.resetSessionCta}</span>
        </button>

        {onOpenClassicScreens && (
          <button
            type="button"
            onClick={onOpenClassicScreens}
            className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-slate-100"
          >
            <span>{t.staffSetup.openClassicFallbackCta}</span>
          </button>
        )}
      </div>

      {resetNotice && (
        <p role="status" className="text-xs font-bold text-emerald-800">
          {t.staffSetup.sessionResetNotice}
        </p>
      )}
    </section>
  );
};
