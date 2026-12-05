'use client';

import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';

/**
 * Configures native iOS & Android shell integrations (StatusBar, SplashScreen)
 * when LabasApp runs inside Capacitor. Safe no-op in standard web browsers.
 */
export function NativeAppBridge() {
  useEffect(() => {
    if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) {
      return;
    }

    const setupNativeShell = async () => {
      try {
        await StatusBar.setStyle({ style: Style.Light });
        if (Capacitor.getPlatform() === 'android') {
          await StatusBar.setBackgroundColor({ color: '#FFFFFF' });
          await StatusBar.setOverlaysWebView({ overlay: false });
        }
      } catch {
        // Ignore if StatusBar plugin is unavailable on current platform
      }

      try {
        await SplashScreen.hide({ fadeOutDuration: 250 });
      } catch {
        // Ignore if SplashScreen already hidden
      }
    };

    void setupNativeShell();
  }, []);

  return null;
}
