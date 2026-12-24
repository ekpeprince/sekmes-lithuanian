'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Flame,
  Zap,
  Heart,
  Volume2,
  VolumeX,
  PlusCircle,
  Bell,
  Coins,
  LogIn,
  AudioLines,
  RefreshCw,
} from 'lucide-react';
import { useGame } from '@/context/GameContext';
import { useAuth } from '@/contexts/AuthContext';
import { sounds } from '@/lib/audio';
import { AuthModal } from '@/components/AuthModal';
import { NotificationModal } from '@/components/NotificationModal';
import { LabasAppLogo } from '@/components/LabasAppLogo';
import { LabasPerksModal } from '@/components/LabasPerksModal';
import { useIsNativeApp } from '@/hooks/useIsNativeApp';

export const Navbar: React.FC = () => {
  const pathname = usePathname();
  const isNativeApp = useIsNativeApp();
  const { progress, refillHearts, spendLabas, toggleSound } = useGame();
  const { user, loading: authLoading } = useAuth();
  const [showHeartModal, setShowHeartModal] = useState(false);
  const [showPerksModal, setShowPerksModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showNotificationModal, setShowNotificationModal] = useState(false);

  // During active lesson or isolated full-page views (/admin, /blog), hide global Navbar
  if (pathname.startsWith('/lesson/') || pathname.startsWith('/admin') || pathname.startsWith('/blog')) {
    return null;
  }

  // Hide global top navigation bar on mobile for tabs that have their own dedicated 56px mobile header
  const hideMobileNavbar =
    pathname.startsWith('/tutor') ||
    pathname.startsWith('/practice') ||
    pathname.startsWith('/league') ||
    pathname.startsWith('/leaderboard') ||
    pathname.startsWith('/token') ||
    pathname.startsWith('/profile');

  return (
    <>
      <header
        className={`sticky top-0 z-40 w-full h-14 border-b border-slate-200/80 bg-white/95 backdrop-blur-md ${
          hideMobileNavbar ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="flex items-center justify-between w-full h-full px-4 md:px-6 max-w-7xl mx-auto gap-3">
          {/* Logo & Brand */}
          <Link href="/" className="flex items-center gap-2.5 group select-none shrink-0 min-h-[44px]">
            <LabasAppLogo
              size="sm"
              priority
              className="group-hover:scale-[1.03] transition-transform duration-150"
            />
            <div className="flex flex-col notranslate justify-center" translate="no">
              <div className="flex items-center text-[17px] sm:text-[18px] font-bold tracking-tight leading-none">
                <span className="text-slate-900 group-hover:text-[#059669] transition-colors duration-150">
                  Labas
                </span>
                <span className="text-[#059669]">App</span>
              </div>
              <span className="hidden sm:block text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500 leading-none mt-1">
                Learn Lithuanian
              </span>
            </div>
          </Link>

          {/* Right Controls & Gamification Stats */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Streak Pill */}
            <div
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-slate-800 text-xs font-semibold tabular-nums transition-colors duration-150 hover:bg-slate-100/80"
              title="Daily Learning Streak"
            >
              <Flame className="h-3.5 w-3.5 text-amber-500 fill-amber-500 shrink-0" />
              <span>{progress.streak}</span>
            </div>

            {/* XP Pill */}
            <div
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-slate-800 text-xs font-semibold tabular-nums transition-colors duration-150 hover:bg-slate-100/80"
              title="Total Experience Points"
            >
              <Zap className="h-3.5 w-3.5 text-[#059669] fill-[#059669] shrink-0" />
              <span>
                {progress.xp}
                <span className="hidden sm:inline ml-1 text-[10px] font-medium text-slate-400">
                  XP
                </span>
              </span>
            </div>

            {/* Hearts Pill */}
            <button
              type="button"
              onClick={() => setShowHeartModal(true)}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-slate-50 hover:bg-rose-50/70 border border-slate-200/80 hover:border-rose-200/80 text-slate-800 text-xs font-semibold tabular-nums transition-colors duration-150 cursor-pointer group"
              title="Hearts remaining (Click to refill)"
            >
              <Heart
                className={`h-3.5 w-3.5 fill-rose-500 text-rose-500 shrink-0 transition-transform duration-150 ${
                  progress.hearts <= 1 ? 'animate-pulse text-rose-600' : 'group-hover:scale-105'
                }`}
              />
              <span>{progress.hearts}</span>
              {progress.hearts < 5 && (
                <PlusCircle className="h-3 w-3 text-[#059669] hidden sm:inline shrink-0" />
              )}
            </button>

            {/* Subtle Desktop Divider */}
            <div className="hidden md:block h-5 w-px bg-slate-200/80 mx-1" aria-hidden="true" />

            {/* Sound Toggle (Desktop) */}
            <button
              type="button"
              onClick={toggleSound}
              title={progress.soundEnabled ? 'Mute audio' : 'Enable audio'}
              aria-label={progress.soundEnabled ? 'Mute audio' : 'Enable audio'}
              className="hidden md:inline-flex items-center justify-center h-9 w-9 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors duration-150 cursor-pointer"
            >
              {progress.soundEnabled ? (
                <Volume2 className="h-[18px] w-[18px] text-[#059669]" />
              ) : (
                <VolumeX className="h-[18px] w-[18px] text-slate-400" />
              )}
            </button>

            {/* Notifications Bell (Desktop) */}
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setShowNotificationModal(true);
              }}
              title="Pranešimai ir priminimai"
              aria-label="Notifications"
              className="hidden md:inline-flex items-center justify-center h-9 w-9 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors duration-150 cursor-pointer"
            >
              <Bell className="h-[18px] w-[18px]" />
            </button>

            {/* Native Speaker Voice Test (Aistė — Desktop) */}
            <button
              type="button"
              onClick={() => {
                sounds.speak('Labas, aš esu Aistė!');
              }}
              title="Test Aistė native Lithuanian voice"
              className="hidden lg:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200/80 bg-white hover:bg-slate-50 hover:border-slate-300 text-xs font-semibold text-slate-700 transition-colors duration-150 cursor-pointer active:scale-[0.98]"
            >
              <AudioLines className="h-3.5 w-3.5 text-[#059669] shrink-0" />
              <span>Aistė</span>
            </button>

            {/* $LABAS Perks Portal (Desktop only — mobile has dedicated $LABAS tab in BottomNav) */}
            <button
              type="button"
              onClick={() => setShowPerksModal(true)}
              className="hidden md:inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-amber-200/90 bg-amber-50/70 hover:bg-amber-100/70 text-amber-900 text-xs font-semibold transition-colors duration-150 cursor-pointer shrink-0 select-none"
              title={isNativeApp ? 'Open Study Perks Store' : 'Open $LABAS Perks Store'}
            >
              <Coins className="h-3.5 w-3.5 text-[#D97706] shrink-0" />
              <span>{isNativeApp ? 'Perks' : '$LABAS'}</span>
            </button>

            {/* Sign In Button when logged out */}
            {!authLoading && !user && (
              <button
                type="button"
                onClick={() => {
                  sounds.playClick();
                  setShowAuthModal(true);
                }}
                className="inline-flex items-center gap-1.5 h-8 sm:h-9 px-3 sm:px-3.5 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold transition-colors duration-150 cursor-pointer shrink-0 active:scale-[0.98]"
              >
                <LogIn className="h-3.5 w-3.5 shrink-0" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Auth Modal */}
      <AuthModal isOpen={showAuthModal} onClose={() => setShowAuthModal(false)} />

      {/* Refill Hearts Modal */}
      {showHeartModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl border border-slate-200/80">
            <div className="text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 border border-rose-100 text-rose-500">
                <Heart className="h-6 w-6 fill-rose-500 text-rose-500" />
              </div>
              <h3 className="text-lg font-bold tracking-tight text-slate-900">
                {progress.hearts === 5 ? 'Hearts are Full' : 'Need More Hearts?'}
              </h3>
              <p className="mt-1.5 text-sm text-slate-500 leading-relaxed">
                You currently have{' '}
                <strong className="text-slate-900 tabular-nums">{progress.hearts} / 5</strong>{' '}
                hearts. Practice to regain hearts or refill them anytime.
              </p>

              <div className="mt-6 flex flex-col gap-2.5">
                {progress.hearts < 5 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        refillHearts();
                        setShowHeartModal(false);
                      }}
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
                    >
                      <RefreshCw className="h-4 w-4" />
                      <span>Refill 5 Hearts (Free)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        spendLabas(0.5, 'hearts');
                        setShowHeartModal(false);
                      }}
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200/90 text-amber-900 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
                    >
                      <Coins className="h-4 w-4 text-[#D97706]" />
                      <span>
                        {isNativeApp ? 'Instant Refill (0.50 Coins)' : 'Instant Refill (0.50 $LABAS)'}
                      </span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowHeartModal(false);
                    setShowPerksModal(true);
                  }}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
                >
                  <Coins className="h-4 w-4 text-[#D97706]" />
                  <span>{isNativeApp ? 'Open Study Perks' : 'Open $LABAS Perks'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowHeartModal(false)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200/80 py-2 font-semibold text-xs text-slate-500 hover:text-slate-700 hover:bg-slate-50 transition-colors duration-150 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* $LABAS In-App Perks & Power-Ups Store Modal */}
      <LabasPerksModal
        isOpen={showPerksModal}
        onClose={() => setShowPerksModal(false)}
      />

      {/* Notifications Pop-up Modal */}
      <NotificationModal
        isOpen={showNotificationModal}
        onClose={() => setShowNotificationModal(false)}
      />
    </>
  );
};
