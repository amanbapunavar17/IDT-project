import { CameraCapabilitySnapshot, CameraPermissionState } from './cameraTypes';

export function isCameraMediaSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return Boolean(
    navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}

export async function inspectCameraPermission(): Promise<CameraPermissionState> {
  try {
    if (
      typeof navigator === 'undefined' ||
      !navigator.permissions ||
      typeof navigator.permissions.query !== 'function'
    ) {
      return isCameraMediaSupported() ? 'unknown' : 'unavailable';
    }
    const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
    if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
      return status.state;
    }
    return 'unknown';
  } catch {
    return isCameraMediaSupported() ? 'unknown' : 'unavailable';
  }
}

export async function inspectVideoInputAvailability(): Promise<boolean | null> {
  try {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.enumerateDevices !== 'function'
    ) {
      return null;
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    if (!Array.isArray(devices) || devices.length === 0) return null;
    return devices.some((d) => d.kind === 'videoinput');
  } catch {
    return null;
  }
}

export async function detectCameraCapabilities(): Promise<CameraCapabilitySnapshot> {
  const mediaDevicesSupported = isCameraMediaSupported();
  if (!mediaDevicesSupported) {
    return {
      mediaDevicesSupported: false,
      hasVideoInputDevice: false,
      permissionState: 'unavailable',
    };
  }

  const [permissionState, hasVideoInputDevice] = await Promise.all([
    inspectCameraPermission(),
    inspectVideoInputAvailability(),
  ]);

  return {
    mediaDevicesSupported,
    hasVideoInputDevice,
    permissionState,
  };
}
