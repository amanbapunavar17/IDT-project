export type CameraPermissionState = 'prompt' | 'granted' | 'denied' | 'unavailable' | 'unknown';

export type CameraConnectionStatus =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'paused'
  | 'disconnected'
  | 'permission_denied'
  | 'unavailable'
  | 'error';

export type VisitorPresenceState =
  | 'no_visitor'
  | 'visitor_detected'
  | 'visitor_present'
  | 'visitor_departed_candidate'
  | 'manual_only';

export interface CameraCapabilitySnapshot {
  mediaDevicesSupported: boolean;
  hasVideoInputDevice: boolean | null;
  permissionState: CameraPermissionState;
}

export interface PresenceTelemetrySnapshot {
  cameraStatus: CameraConnectionStatus;
  presenceState: VisitorPresenceState;
  detectionMethod: 'local_optical_motion_region';
  motionRatio: number;
  lastActivityAt: string | null;
  greetingTriggeredForVisit: boolean;
  privacyNotice: string;
}
