import React from 'react';
import { Camera, Globe, Mic, MicOff, ShieldCheck, VolumeX } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { RobotState } from '../../services/conversation/conversationTypes';
import { CameraConnectionStatus, VisitorPresenceState } from '../../services/camera/cameraTypes';
import { VoiceCapabilities } from '../../services/voice/voiceTypes';

interface AssistantStatusProps {
  robotState: RobotState;
  cameraStatus: CameraConnectionStatus;
  presenceState: VisitorPresenceState;
  voiceCapabilities: VoiceCapabilities;
  isListening: boolean;
}

export const AssistantStatus: React.FC<AssistantStatusProps> = ({
  robotState,
  cameraStatus,
  presenceState,
  voiceCapabilities,
  isListening,
}) => {
  const { t, language } = useKiosk();

  const langLabel =
    language === 'kn' ? 'ಕನ್ನಡ (kn-IN)' : language === 'hi' ? 'हिन्दी (hi-IN)' : 'English (en-IN)';

  const cameraLabel =
    presenceState === 'visitor_present' || presenceState === 'visitor_detected'
      ? t.voiceKiosk.cameraStates.visitorPresent
      : cameraStatus === 'active'
        ? t.voiceKiosk.cameraStates.active
        : cameraStatus === 'permission_denied'
          ? t.voiceKiosk.cameraStates.denied
          : cameraStatus === 'unavailable' || cameraStatus === 'disconnected'
            ? t.voiceKiosk.cameraStates.unavailable
            : t.voiceKiosk.cameraStates.paused;

  const micAvailable = voiceCapabilities.micPermission !== 'denied' && voiceCapabilities.hasAudioInputDevice !== false;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs font-bold sm:text-sm">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-900 px-3 py-1 text-white">
          <span>{t.voiceKiosk.robotStates[robotState]}</span>
        </span>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1 text-slate-900">
          <Globe className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
          <span>{langLabel}</span>
        </span>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${
            isListening
              ? 'border-emerald-600 bg-emerald-100 text-emerald-950'
              : micAvailable
                ? 'border-slate-300 bg-white text-slate-800'
                : 'border-amber-400 bg-amber-50 text-amber-950'
          }`}
        >
          {micAvailable ? (
            <Mic className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
          ) : (
            <MicOff className="h-3.5 w-3.5 text-amber-800" aria-hidden="true" />
          )}
          <span>{isListening ? t.voiceKiosk.micListeningLabel : t.voiceKiosk.micReadyLabel}</span>
        </span>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1 text-slate-800">
          <Camera className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
          <span>
            {t.voiceKiosk.cameraPresenceLabel}: {cameraLabel}
          </span>
        </span>
      </div>

      {!voiceCapabilities.ttsVoiceAvailable && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950">
          <VolumeX className="h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
          <span>{t.voiceKiosk.voiceOutputUnavailableHint}</span>
        </div>
      )}

      {cameraStatus === 'active' && (
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{t.voiceKiosk.privacyCameraBadge}</span>
        </div>
      )}
    </div>
  );
};
