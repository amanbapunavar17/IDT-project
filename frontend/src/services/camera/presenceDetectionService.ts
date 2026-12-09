import { VisitorPresenceState } from './cameraTypes';

export interface PresenceDetectorConfig {
  sampleIntervalMs?: number;
  motionPixelThreshold?: number;
  activeMotionRatioThreshold?: number;
  consecutiveHitsRequired?: number;
  departureGraceMs?: number;
}

export interface PresenceDetectorCallbacks {
  onPresenceChange: (state: VisitorPresenceState, motionRatio: number) => void;
  onNewVisitorGreetingReady: () => void;
  onVisitorDepartedCandidate: () => void;
}

/**
 * Pure-local optical frame-difference presence detector.
 *
 * PRIVACY & CLINICAL DISCLOSURE:
 * - Does NOT detect faces, recognize identities, extract embeddings, or save frames.
 * - Samples an in-memory 64x48 canvas luminance delta purely to notice when a
 *   visitor stands in front of or leaves the station.
 */
export class LocalPresenceDetector {
  private readonly sampleIntervalMs: number;
  private readonly pixelDeltaThreshold: number;
  private readonly ratioThreshold: number;
  private readonly consecutiveHitsRequired: number;
  private readonly departureGraceMs: number;

  private timerId: number | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private previousFrameGray: Uint8Array | null = null;

  private presenceState: VisitorPresenceState = 'no_visitor';
  private consecutiveActiveFrames = 0;
  private lastActivityMs = 0;
  private greetingTriggeredThisVisit = false;
  private departedNotified = false;

  constructor(config: PresenceDetectorConfig = {}) {
    this.sampleIntervalMs = config.sampleIntervalMs ?? 300;
    this.pixelDeltaThreshold = config.motionPixelThreshold ?? 22;
    this.ratioThreshold = config.activeMotionRatioThreshold ?? 0.06;
    this.consecutiveHitsRequired = config.consecutiveHitsRequired ?? 2;
    this.departureGraceMs = config.departureGraceMs ?? 25000;
  }

  getPresenceState(): VisitorPresenceState {
    return this.presenceState;
  }

  hasGreetedCurrentVisit(): boolean {
    return this.greetingTriggeredThisVisit;
  }

  /**
   * Pure deterministic helper allowing unit tests and frame sampler to share identical logic.
   */
  static computeLuminanceDiffRatio(
    currentGray: Uint8Array,
    previousGray: Uint8Array | null,
    pixelDeltaThreshold: number
  ): number {
    if (!previousGray || previousGray.length !== currentGray.length || currentGray.length === 0) {
      return 0;
    }
    let changed = 0;
    for (let i = 0; i < currentGray.length; i += 1) {
      if (Math.abs(currentGray[i] - previousGray[i]) >= pixelDeltaThreshold) {
        changed += 1;
      }
    }
    return changed / currentGray.length;
  }

  /**
   * Process one grayscale buffer frame and advance presence + greeting latch state.
   */
  processGrayscaleFrame(
    gray: Uint8Array,
    nowMs: number,
    callbacks: PresenceDetectorCallbacks
  ): { state: VisitorPresenceState; motionRatio: number } {
    const ratio = LocalPresenceDetector.computeLuminanceDiffRatio(
      gray,
      this.previousFrameGray,
      this.pixelDeltaThreshold
    );
    this.previousFrameGray = gray;

    if (ratio >= this.ratioThreshold) {
      this.consecutiveActiveFrames += 1;
      this.lastActivityMs = nowMs;
      this.departedNotified = false;

      if (
        this.presenceState === 'no_visitor' &&
        this.consecutiveActiveFrames >= this.consecutiveHitsRequired
      ) {
        this.presenceState = 'visitor_detected';
        callbacks.onPresenceChange(this.presenceState, ratio);
        if (!this.greetingTriggeredThisVisit) {
          this.greetingTriggeredThisVisit = true;
          callbacks.onNewVisitorGreetingReady();
        }
        this.presenceState = 'visitor_present';
        callbacks.onPresenceChange(this.presenceState, ratio);
      } else if (this.presenceState === 'visitor_departed_candidate') {
        this.presenceState = 'visitor_present';
        callbacks.onPresenceChange(this.presenceState, ratio);
      }
    } else {
      this.consecutiveActiveFrames = 0;
      if (
        this.presenceState === 'visitor_present' &&
        this.lastActivityMs > 0 &&
        nowMs - this.lastActivityMs >= this.departureGraceMs &&
        !this.departedNotified
      ) {
        this.presenceState = 'visitor_departed_candidate';
        this.departedNotified = true;
        callbacks.onPresenceChange(this.presenceState, ratio);
        callbacks.onVisitorDepartedCandidate();
      }
    }

    return { state: this.presenceState, motionRatio: ratio };
  }

  startMonitoring(videoEl: HTMLVideoElement, callbacks: PresenceDetectorCallbacks): void {
    this.stopMonitoring();

    if (typeof document === 'undefined') return;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 64;
    this.canvas.height = 48;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });

    if (!this.ctx) return;

    this.timerId = window.setInterval(() => {
      if (!this.ctx || !this.canvas) return;
      if (videoEl.readyState < 2 || videoEl.videoWidth === 0) return;

      this.ctx.drawImage(videoEl, 0, 0, 64, 48);
      const img = this.ctx.getImageData(0, 0, 64, 48).data;
      const gray = new Uint8Array(64 * 48);
      for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) {
        gray[i] = (img[p] * 3 + img[p + 1] * 6 + img[p + 2]) / 10;
      }
      this.processGrayscaleFrame(gray, Date.now(), callbacks);
    }, this.sampleIntervalMs);
  }

  markManualVisitorActive(): void {
    this.presenceState = 'visitor_present';
    this.greetingTriggeredThisVisit = true;
    this.lastActivityMs = Date.now();
    this.departedNotified = false;
  }

  resetSession(): void {
    this.presenceState = 'no_visitor';
    this.consecutiveActiveFrames = 0;
    this.lastActivityMs = 0;
    this.greetingTriggeredThisVisit = false;
    this.departedNotified = false;
    this.previousFrameGray = null;
  }

  stopMonitoring(): void {
    if (this.timerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.canvas = null;
    this.ctx = null;
  }
}
