'use client';

import { useEffect } from 'react';

/**
 * Ensures direct hash URLs (e.g. /privacy#delete-account) scroll accurately
 * to the target anchor after Next.js App Router client hydration.
 */
export function HashScrollHandler() {
  useEffect(() => {
    const scrollToHash = () => {
      const rawHash = window.location.hash;
      if (!rawHash || rawHash.length < 2) return;
      const targetId = decodeURIComponent(rawHash.slice(1));
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };

    // Run after initial paint/hydration and again briefly in case fonts/layout settle
    const rafId = window.requestAnimationFrame(scrollToHash);
    const timerId = window.setTimeout(scrollToHash, 180);
    window.addEventListener('hashchange', scrollToHash);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.removeEventListener('hashchange', scrollToHash);
    };
  }, []);

  return null;
}
