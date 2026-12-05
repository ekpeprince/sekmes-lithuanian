import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

/**
 * Native Capacitor Haptics + Web Vibration fallback manager for LabasApp.
 * Triggers real iOS Taptic Engine & Android native haptics inside the
 * Capacitor shell for lesson combos, streaks, and tactile controls.
 */
class HapticManager {
  private enabled: boolean = true;

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private isNative(): boolean {
    try {
      return typeof window !== 'undefined' && Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  }

  private vibrateWeb(pattern: number | number[]): void {
    if (!this.enabled || typeof window === 'undefined') return;
    try {
      if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore vibration error on unsupported browsers
    }
  }

  // Light tactile tick: UI taps, word bank selections, card flips
  public tap(): void {
    if (!this.enabled) return;
    if (this.isNative()) {
      void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
      return;
    }
    this.vibrateWeb(15);
  }

  // Crisp success feedback: Correct answer, quest completion, combo hit
  public success(): void {
    if (!this.enabled) return;
    if (this.isNative()) {
      void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
      return;
    }
    this.vibrateWeb([40, 50, 40]);
  }

  // Warning/error pulse: Wrong answer, heart lost
  public error(): void {
    if (!this.enabled) return;
    if (this.isNative()) {
      void Haptics.notification({ type: NotificationType.Error }).catch(() => {});
      return;
    }
    this.vibrateWeb([90, 60, 120]);
  }

  // Celebratory feedback: Lesson/node complete, combo milestone, Duel victory
  public victory(): void {
    if (!this.enabled) return;
    if (this.isNative()) {
      void Haptics.notification({ type: NotificationType.Success })
        .then(() => Haptics.impact({ style: ImpactStyle.Heavy }))
        .catch(() => {});
      return;
    }
    this.vibrateWeb([50, 70, 50, 70, 120, 80, 200]);
  }

  // Urgency tick: Last 3 seconds of round timer in Battle or Speed Drill
  public warningTick(): void {
    if (!this.enabled) return;
    if (this.isNative()) {
      void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
      return;
    }
    this.vibrateWeb(30);
  }

  // Duel Alert buzz: Incoming duel invite or friend joined
  public duelAlert(): void {
    if (!this.enabled) return;
    if (this.isNative()) {
      void Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
      return;
    }
    this.vibrateWeb([80, 80, 80, 80, 150]);
  }
}

export const haptics = new HapticManager();
