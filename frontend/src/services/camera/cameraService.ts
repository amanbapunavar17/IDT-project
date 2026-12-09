import { CameraConnectionStatus } from './cameraTypes';

export interface CameraStreamCallbacks {
  onStatusChange: (status: CameraConnectionStatus) => void;
  onDisconnected?: () => void;
}

/**
 * Privacy-preserving local camera stream controller.
 *
 * Guarantees:
 * - Requests low-resolution local video only (`audio: false`).
 * - Never captures photos, recordings, facial embeddings, or uploads frames.
 * - Immediately releases all MediaStreamTrack instances when stopped or disabled.
 */
export class LocalCameraService {
  private stream: MediaStream | null = null;
  private status: CameraConnectionStatus = 'idle';

  getStatus(): CameraConnectionStatus {
    return this.status;
  }

  getActiveStream(): MediaStream | null {
    return this.stream;
  }

  async startCamera(callbacks: CameraStreamCallbacks): Promise<MediaStream | null> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this.status = 'unavailable';
      callbacks.onStatusChange('unavailable');
      return null;
    }

    this.stopCamera();
    this.status = 'requesting';
    callbacks.onStatusChange('requesting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 320 },
          height: { ideal: 240 },
          frameRate: { ideal: 10, max: 15 },
        },
        audio: false,
      });

      this.stream = stream;
      this.status = 'active';
      callbacks.onStatusChange('active');

      stream.getVideoTracks().forEach((track) => {
        track.onended = () => {
          if (this.stream === stream) {
            this.stream = null;
            this.status = 'disconnected';
            callbacks.onStatusChange('disconnected');
            callbacks.onDisconnected?.();
          }
        };
      });

      return stream;
    } catch (err) {
      const name = (err as { name?: string })?.name ?? '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.status = 'permission_denied';
        callbacks.onStatusChange('permission_denied');
      } else if (
        name === 'NotFoundError' ||
        name === 'DevicesNotFoundError' ||
        name === 'OverconstrainedError'
      ) {
        this.status = 'unavailable';
        callbacks.onStatusChange('unavailable');
      } else {
        this.status = 'error';
        callbacks.onStatusChange('error');
      }
      return null;
    }
  }

  stopCamera(nextStatus: CameraConnectionStatus = 'paused'): void {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => {
        try {
          track.onended = null;
          track.stop();
        } catch {
          // Ignore track stop cleanup error
        }
      });
      this.stream = null;
    }
    this.status = nextStatus;
  }
}

export const localCameraService = new LocalCameraService();
