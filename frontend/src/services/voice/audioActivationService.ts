/**
 * Manages browser audio autoplay unlock for unassisted kiosk voice greetings.
 *
 * Browsers (Chrome / Edge / Firefox) block programmatic Audio & speechSynthesis
 * triggered asynchronously (for example by camera presence detection) until a user
 * gesture has unlocked the page audio context.
 */

type ActivationListener = (state: { activated: boolean; blocked: boolean }) => void;

class KioskAudioActivationService {
  private activated = false;
  private blocked = false;
  private audioCtx: AudioContext | null = null;
  private listeners = new Set<ActivationListener>();

  isActivated(): boolean {
    return this.activated;
  }

  wasAutoplayBlocked(): boolean {
    return this.blocked;
  }

  subscribe(listener: ActivationListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const snapshot = { activated: this.activated, blocked: this.blocked };
    this.listeners.forEach((fn) => fn(snapshot));
  }

  /**
   * Call synchronously inside a staff/visitor click or keydown handler.
   */
  async activateFromUserGesture(): Promise<boolean> {
    this.blocked = false;

    try {
      if (typeof window !== 'undefined') {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          if (!this.audioCtx) {
            this.audioCtx = new AudioCtx();
          }
          if (this.audioCtx.state === 'suspended') {
            await this.audioCtx.resume();
          }
          // Play zero-gain micro buffer so Chromium unlocks Web Audio cleanly
          const buffer = this.audioCtx.createBuffer(1, 1, 22050);
          const source = this.audioCtx.createBufferSource();
          source.buffer = buffer;
          source.connect(this.audioCtx.destination);
          source.start(0);
        }

        if (
          typeof window.speechSynthesis !== 'undefined' &&
          typeof window.speechSynthesis.resume === 'function'
        ) {
          window.speechSynthesis.resume();
        }
      }
      this.activated = true;
      this.notify();
      return true;
    } catch {
      this.activated = false;
      this.blocked = true;
      this.notify();
      return false;
    }
  }

  markPlaybackSucceeded(): void {
    if (!this.activated || this.blocked) {
      this.activated = true;
      this.blocked = false;
      this.notify();
    }
  }

  markAutoplayBlocked(): void {
    this.blocked = true;
    this.activated = false;
    this.notify();
  }

  reset(): void {
    this.activated = false;
    this.blocked = false;
    this.notify();
  }
}

export const kioskAudioActivation = new KioskAudioActivationService();
