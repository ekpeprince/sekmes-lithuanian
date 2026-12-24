'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import confetti from 'canvas-confetti';
import {
  Wallet,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ArrowUpRight,
  ShieldCheck,
  Copy,
  Check,
  X,
  History,
  Settings,
  BellRing,
  Heart,
  RotateCcw,
  MessageCircle,
  Sparkles,
  Trash2,
  FileText,
  LogIn,
  LogOut,
  ArrowRight,
  ChevronRight,
  Coins,
} from 'lucide-react';
import { useGame } from '@/context/GameContext';
import { useAuth } from '@/contexts/AuthContext';
import { getAllLessons } from '@/data/curriculum';
import { saveProgressToCloud, loadTokenClaimsFromCloud } from '@/lib/progressSync';
import { sounds } from '@/lib/audio';
import { logEvent } from '@/lib/telemetry';
import { AuthModal } from '@/components/AuthModal';
import { NotificationModal } from '@/components/NotificationModal';
import { OfflineAudioPackCard } from '@/components/OfflineAudioPackCard';
import { LithuanianFlagEmblem } from '@/components/LithuanianFlagEmblem';
import StellarWalletModal from '@/components/profile/StellarWalletModal';
import { LabasPerksModal } from '@/components/LabasPerksModal';
import { useIsNativeApp } from '@/hooks/useIsNativeApp';
import { LEAGUE_TIERS, LeagueTier, getLeagueTierByXp } from '@/lib/league';
import { TokenClaimRecord } from '@/types/lesson';

const XP_PER_LABAS = 100;
const MIN_CLAIM_XP = 500;
const STELLAR_PUBKEY_REGEX = /^G[A-Z2-7]{55}$/;

interface TrustlineCheckState {
  checking: boolean;
  checked: boolean;
  hasTrustline: boolean;
  accountExists: boolean;
  issuerConfigured: boolean;
  assetCode: string;
  issuerPublicKey: string | null;
  errorCode: string | null;
  message: string | null;
}

const StellarMark: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2" />
    <path
      d="M3.5 15.5L20.5 8.5M3.5 12L20.5 5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

/* ============================================================================
 * 1. CLEAN PROFILE CARD (Identity, Curriculum Progress & 4 Core Stats)
 * ========================================================================== */
interface ProfileHeaderProps {
  displayName: string;
  level: number;
  gems: number;
  completedCount: number;
  totalCount: number;
  completionPercent: number;
  tierName: string;
  tierIcon: string;
  streakDays: number;
  timeLearnedFormatted: string;
  wordsMasteredCount: number;
  duelsWonCount: number;
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
}

export const ProfileHeader: React.FC<ProfileHeaderProps> = ({
  displayName,
  level,
  gems,
  completedCount,
  totalCount,
  completionPercent,
  tierName,
  tierIcon,
  streakDays,
  timeLearnedFormatted,
  wordsMasteredCount,
  duelsWonCount,
  onOpenNotifications,
  onOpenSettings,
}) => {
  return (
    <div className="rounded-3xl bg-white border border-slate-200/90 p-5 sm:p-6 shadow-2xs">
      {/* Top Identity Row */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="relative shrink-0">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center">
              <LithuanianFlagEmblem size="md" />
            </div>
            <div className="absolute -bottom-1 -right-1 rounded-full bg-emerald-600 text-white font-black text-[10px] px-2 py-0.5 border-2 border-white">
              L{level}
            </div>
          </div>

          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black text-slate-900 truncate">
              {displayName}
            </h1>
            <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 mt-0.5">
              <span>{tierIcon}</span>
              <span>{tierName}</span>
              <span>•</span>
              <span className="text-amber-600 font-bold inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3 fill-amber-500 text-amber-500" />
                {gems} Gems
              </span>
            </p>
          </div>
        </div>

        {/* Utility Icons (Desktop only; mobile uses clean Profile top header) */}
        <div className="hidden md:flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenNotifications}
            className="flex items-center justify-center h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-600 transition-colors cursor-pointer"
            title="Study Reminders & Notifications"
            aria-label="Notifications"
          >
            <BellRing className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center justify-center h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-600 transition-colors cursor-pointer"
            title="Settings & Audio"
            aria-label="Settings"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Curriculum Progress Bar */}
      <div className="mt-5">
        <div className="flex items-center justify-between text-xs text-slate-500 font-semibold mb-1.5">
          <span>Curriculum Progress</span>
          <span className="text-slate-800 font-bold tabular-nums">
            {completedCount} / {totalCount} Lessons ({completionPercent}%)
          </span>
        </div>
        <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${Math.max(completionPercent, completedCount > 0 ? 4 : 0)}%` }}
          />
        </div>
      </div>

      {/* Clean 4-Metric Summary Divider Row */}
      <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-4 gap-2 text-center">
        <div>
          <div className="text-base sm:text-lg font-black text-slate-900 tabular-nums">
            {streakDays}d
          </div>
          <div className="text-[11px] font-medium text-slate-400">Streak</div>
        </div>
        <div>
          <div className="text-base sm:text-lg font-black text-slate-900 tabular-nums">
            {timeLearnedFormatted}
          </div>
          <div className="text-[11px] font-medium text-slate-400">Time Learned</div>
        </div>
        <div>
          <div className="text-base sm:text-lg font-black text-slate-900 tabular-nums">
            {wordsMasteredCount}
          </div>
          <div className="text-[11px] font-medium text-slate-400">Words</div>
        </div>
        <div>
          <div className="text-base sm:text-lg font-black text-slate-900 tabular-nums">
            {duelsWonCount}
          </div>
          <div className="text-[11px] font-medium text-slate-400">Duels Won</div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. SIMPLE, UNCLUTTERED STELLAR $LABAS REWARDS CARD
 * ========================================================================== */
interface StellarRewardsCardProps {
  xpBalance: number;
  internalLabasBalance: number;
  claimableLabasTokens: number;
  convertibleXp: number;
  canMeetMinThreshold: boolean;
  thresholdProgressPercent: number;
  linkedWallet: string | null;
  walletActivated: boolean;
  isClaiming: boolean;
  claimError: {
    message: string;
    code?: string | null;
    issuerPublicKey?: string | null;
    assetCode?: string;
  } | null;
  claimSuccess: {
    transactionHash: string;
    explorerUrl: string;
    issuedTokenAmount: number;
    xpClaimed: number;
    updatedXpBalance: number;
  } | null;
  claimHistory: TokenClaimRecord[];
  copiedKey: string | null;
  isToppingUp: boolean;
  topUpSuccess: string | null;
  topUpError: string | null;
  onOpenWalletModal: () => void;
  onOpenPerksModal: () => void;
  onClaimTokens: () => void;
  onTopUpLobstr: () => void;
  onDismissError: () => void;
  onCopyText: (text: string, label: string) => void;
}

export const StellarRewardsCard: React.FC<StellarRewardsCardProps> = ({
  xpBalance,
  internalLabasBalance,
  claimableLabasTokens,
  convertibleXp,
  canMeetMinThreshold,
  thresholdProgressPercent,
  linkedWallet,
  walletActivated,
  isClaiming,
  claimError,
  claimSuccess,
  claimHistory,
  copiedKey,
  isToppingUp,
  topUpSuccess,
  topUpError,
  onOpenWalletModal,
  onOpenPerksModal,
  onClaimTokens,
  onTopUpLobstr,
  onDismissError,
  onCopyText,
}) => {
  const isWithdrawReady = Boolean(linkedWallet && canMeetMinThreshold && !isClaiming);

  return (
    <section
      aria-label="Stellar Mainnet $LABAS Rewards"
      className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6"
    >
      {/* Header — Row 1: Title + Status Pill; Row 2: Subtitle + Linked Wallet */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-center text-[#059669] shrink-0">
            <StellarMark className="w-[18px] h-[18px]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold tracking-tight text-slate-900">
                $LABAS Balance
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 text-[11px] font-semibold text-[#059669] shrink-0">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                {walletActivated ? 'Mainnet Active' : 'Gasless Hybrid'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 leading-snug">
              100 XP = 1 $LABAS &middot; Withdraw at 5.00 $LABAS
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenWalletModal}
          className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 h-10 text-xs font-semibold transition-colors duration-150 cursor-pointer shrink-0 self-start sm:self-auto ${
            linkedWallet
              ? 'bg-slate-50 hover:bg-slate-100 text-slate-700 font-mono border border-slate-200/80'
              : 'bg-slate-900 hover:bg-slate-800 text-white'
          }`}
        >
          <Wallet className={`h-3.5 w-3.5 shrink-0 ${linkedWallet ? 'text-[#059669]' : 'text-emerald-400'}`} />
          {linkedWallet ? (
            <span>
              {linkedWallet.slice(0, 5)}...{linkedWallet.slice(-4)}
            </span>
          ) : (
            <span>Link Wallet</span>
          )}
        </button>
      </div>

      {/* Hero Balance & Secondary XP Metric */}
      <div className="mt-5 pt-5 border-t border-slate-100 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
            Available Balance
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 tabular-nums">
              {internalLabasBalance.toFixed(2)}
            </span>
            <span className="text-sm font-semibold text-[#059669]">$LABAS</span>
          </div>
        </div>

        <div className="flex flex-col items-start sm:items-end gap-1.5">
          <div className="text-xs text-slate-500 font-medium tabular-nums">
            Earned XP:{' '}
            <span className="font-semibold text-slate-900">{xpBalance.toLocaleString()} XP</span>
          </div>
          <button
            type="button"
            onClick={onOpenPerksModal}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-[#059669] bg-slate-50 hover:bg-emerald-50/60 border border-slate-200/80 hover:border-emerald-200/80 px-3 py-1.5 rounded-lg transition-colors duration-150 cursor-pointer"
          >
            <span>Spend in Perks Store</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          </button>
        </div>
      </div>

      {/* Threshold Progress Bar */}
      <div className="mt-5">
        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-2">
          <span className="leading-snug">
            {canMeetMinThreshold
              ? `Ready to withdraw ${claimableLabasTokens.toFixed(2)} $LABAS (${convertibleXp} XP)`
              : `Earn ${((MIN_CLAIM_XP - xpBalance) / XP_PER_LABAS).toFixed(2)} more $LABAS to unlock withdrawal`}
          </span>
          <span className="text-slate-700 font-semibold tabular-nums shrink-0">
            {Math.min(internalLabasBalance, MIN_CLAIM_XP / XP_PER_LABAS).toFixed(2)} / {(MIN_CLAIM_XP / XP_PER_LABAS).toFixed(2)}
          </span>
        </div>
        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full bg-[#059669] transition-all duration-300"
            style={{ width: `${thresholdProgressPercent}%` }}
          />
        </div>
      </div>

      {/* Error Notice */}
      {claimError && (
        <div
          role="alert"
          className="mt-4 rounded-xl bg-rose-50/80 border border-rose-200/80 p-3.5 text-xs text-rose-900 flex items-start gap-2.5"
        >
          <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0 space-y-1.5">
            <p className="text-rose-800 font-medium leading-relaxed">{claimError.message}</p>
            {(claimError.code === 'op_no_trust' || claimError.code === 'account_not_found') &&
              claimError.issuerPublicKey && (
                <button
                  type="button"
                  onClick={() => onCopyText(claimError.issuerPublicKey!, 'issuer')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-rose-200 font-mono text-[11px] font-semibold text-rose-800 hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  <span>
                    Copy Issuer: {claimError.issuerPublicKey.slice(0, 6)}...
                    {claimError.issuerPublicKey.slice(-4)}
                  </span>
                  {copiedKey === 'issuer' ? (
                    <Check className="w-3 h-3 text-[#059669]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                </button>
              )}
          </div>
          <button
            type="button"
            onClick={onDismissError}
            className="text-rose-400 hover:text-rose-700 p-1 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Confirmation Notice */}
      {claimSuccess && (
        <div
          role="status"
          className="mt-4 rounded-xl bg-emerald-50/80 border border-emerald-200/80 p-3.5 text-xs text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="h-4 w-4 text-[#059669] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <span className="font-semibold block tabular-nums">
                Sent +{claimSuccess.issuedTokenAmount} $LABAS to your wallet
              </span>
              <p className="text-[11px] text-emerald-800 leading-relaxed">
                In LOBSTR, open <strong>Menu &rarr; Pending &rarr; Accept</strong> to view your tokens in My Assets.
              </p>
            </div>
          </div>
          <a
            href={claimSuccess.explorerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#059669] hover:text-[#047857] shrink-0 self-end sm:self-center"
          >
            <span>Explorer</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {/* Primary Action Button (Sole 10% Brand Accent CTA) */}
      <button
        type="button"
        onClick={!linkedWallet ? onOpenWalletModal : onClaimTokens}
        disabled={Boolean(linkedWallet && (!canMeetMinThreshold || isClaiming))}
        className={`mt-5 w-full h-11 rounded-xl px-4 text-sm font-semibold flex items-center justify-center gap-2 transition-colors duration-150 ${
          isClaiming
            ? 'bg-[#059669]/80 text-white cursor-wait'
            : !linkedWallet
            ? 'bg-slate-900 hover:bg-slate-800 text-white cursor-pointer'
            : isWithdrawReady
            ? 'bg-[#059669] hover:bg-[#047857] text-white cursor-pointer'
            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
        }`}
      >
        {isClaiming ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Confirming on Stellar Mainnet...</span>
          </>
        ) : !linkedWallet ? (
          <>
            <Wallet className="h-4 w-4 text-emerald-400" />
            <span>Link Stellar Wallet to Withdraw</span>
          </>
        ) : (
          <>
            <span>Withdraw to Mainnet</span>
            <ArrowUpRight className="h-4 w-4" />
          </>
        )}
      </button>

      {/* 5 XLM LOBSTR Activation Sponsor Helper — Calm Secondary Surface */}
      {linkedWallet && (
        <div className="mt-3 p-4 rounded-xl bg-slate-50/80 border border-slate-200/80 flex flex-col gap-3">
          <div className="space-y-1">
            <span className="text-xs font-semibold flex items-center gap-1.5 text-slate-900">
              <ShieldCheck className="w-4 h-4 text-[#D97706] shrink-0" />
              <span>Need 5 XLM reserve in LOBSTR?</span>
            </span>
            <p className="text-xs text-slate-500 leading-relaxed">
              LOBSTR requires a 5 XLM reserve to accept pending claims. LabasApp can sponsor your remaining balance for free.
            </p>
          </div>
          <button
            type="button"
            onClick={onTopUpLobstr}
            disabled={isToppingUp}
            className="w-full h-11 rounded-xl bg-white hover:bg-slate-100/80 active:scale-[0.99] border border-slate-200/90 text-slate-800 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-all duration-150 cursor-pointer disabled:opacity-50"
          >
            {isToppingUp ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />
                <span>Funding reserve...</span>
              </>
            ) : (
              <span>Sponsor 5 XLM Reserve (Free)</span>
            )}
          </button>
          {topUpSuccess && (
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-900 font-medium text-xs flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              <span>{topUpSuccess}</span>
            </div>
          )}
          {topUpError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200/80 text-rose-900 font-medium text-xs flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>{topUpError}</span>
            </div>
          )}
        </div>
      )}

      {/* Compact Recent Claims — Stacked Helper Note (zero collision with heading) */}
      {claimHistory.length > 0 && (
        <div className="mt-5 pt-4 border-t border-slate-100 space-y-2.5">
          <div className="flex flex-col items-start gap-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              <History className="w-3.5 h-3.5" />
              <span>Recent Claims</span>
            </div>
            <span className="inline-flex items-center text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1 rounded-lg font-medium border border-slate-200/80">
              LOBSTR: Menu &rarr; Pending to Accept
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {claimHistory.slice(0, 2).map((item) => (
              <div
                key={item.id || item.transactionHash}
                className="py-2.5 first:pt-1 last:pb-0 flex items-center justify-between gap-2 text-xs text-slate-600"
              >
                <span className="font-semibold text-slate-900 tabular-nums">
                  +{item.tokenAmount} ${item.assetCode || 'LABAS'}{' '}
                  <span className="text-slate-400 font-normal">({item.xpClaimed} XP)</span>
                </span>
                <a
                  href={
                    item.explorerUrl ||
                    `https://stellar.expert/explorer/public/tx/${item.transactionHash}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400 hover:text-emerald-600 shrink-0"
                >
                  <span>{item.transactionHash.slice(0, 8)}...</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};

export const MilestonesSection: React.FC<{
  streakDays: number;
  wordsMasteredCount: number;
  voiceDrillsCount: number;
}> = () => null;

/* ============================================================================
 * MINIMALIST, CLEAN PROFILE PAGE (ProfileDashboard)
 * ========================================================================== */
export const ProfileDashboard: React.FC<{ mode?: 'profile' | 'wallet' }> = ({
  mode = 'profile',
}) => {
  const {
    progress,
    totalPracticeSeconds,
    wordsMasteredCount,
    duelsWonCount,
    formatTimeLearned,
    refillHearts,
    resetProgress,
    setStellarWallet,
    applyXpClaim,
  } = useGame();
  const { user, loading: authLoading, signOut, deleteAccount } = useAuth();
  const isNativeApp = useIsNativeApp();

  const [showWalletModal, setShowWalletModal] = useState(false);
  const [showPerksModal, setShowPerksModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteSuccess, setDeleteSuccess] = useState(false);

  const [walletInput, setWalletInput] = useState(progress.stellarPublicKey || '');
  const [walletInputError, setWalletInputError] = useState<string | null>(null);
  const [isSavingWallet, setIsSavingWallet] = useState(false);

  const [isClaiming, setIsClaiming] = useState(false);
  const [isToppingUp, setIsToppingUp] = useState(false);
  const [topUpSuccess, setTopUpSuccess] = useState<string | null>(null);
  const [topUpError, setTopUpError] = useState<string | null>(null);

  const [claimError, setClaimError] = useState<{
    message: string;
    code?: string | null;
    issuerPublicKey?: string | null;
    assetCode?: string;
  } | null>(null);

  const [claimSuccess, setClaimSuccess] = useState<{
    transactionHash: string;
    explorerUrl: string;
    issuedTokenAmount: number;
    xpClaimed: number;
    updatedXpBalance: number;
  } | null>(null);

  const [trustlineState, setTrustlineState] = useState<TrustlineCheckState>({
    checking: false,
    checked: false,
    hasTrustline: false,
    accountExists: false,
    issuerConfigured: false,
    assetCode: 'LABASCOIN',
    issuerPublicKey: null,
    errorCode: null,
    message: null,
  });

  const [claimHistory, setClaimHistory] = useState<TokenClaimRecord[]>(
    progress.claimHistory || []
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const allLessons = getAllLessons();
  const completedCount = progress.completedLessons.length;
  const totalCount = allLessons.length;
  const completionPercent = Math.round((completedCount / Math.max(1, totalCount)) * 100);

  const xpBalance = typeof progress.xpBalance === 'number' ? progress.xpBalance : progress.xp;
  const lifetimeXp = Math.max(
    progress.lifetimeXpEarned || 0,
    xpBalance,
    progress.xp || 0
  );
  const level = Math.floor(lifetimeXp / 50) + 1;
  const displayName =
    user?.displayName || (user?.email ? user.email.split('@')[0] : 'Lithuanian Learner');

  const userTier =
    progress.leagueTier && LEAGUE_TIERS[progress.leagueTier as LeagueTier]
      ? (progress.leagueTier as LeagueTier)
      : getLeagueTierByXp(lifetimeXp);
  const tierConfig = LEAGUE_TIERS[userTier] || LEAGUE_TIERS['Geležis'];

  const streakDays = progress.streakDays ?? progress.streak ?? 1;
  const linkedWallet = progress.stellarPublicKey || null;
  const walletActivated = Boolean(progress.walletActivated || trustlineState.hasTrustline);

  const internalLabasBalance =
    typeof progress.internalLabasBalance === 'number'
      ? Math.max(progress.internalLabasBalance, Number((xpBalance / XP_PER_LABAS).toFixed(4)))
      : Number((xpBalance / XP_PER_LABAS).toFixed(4));

  const canMeetMinThreshold = xpBalance >= MIN_CLAIM_XP || internalLabasBalance >= MIN_CLAIM_XP / XP_PER_LABAS;
  const convertibleXp = canMeetMinThreshold
    ? Math.floor(xpBalance / XP_PER_LABAS) * XP_PER_LABAS
    : 0;
  const claimableLabasTokens = convertibleXp / XP_PER_LABAS;
  const thresholdProgressPercent = Math.min(
    100,
    Math.round((xpBalance / MIN_CLAIM_XP) * 100)
  );

  useEffect(() => {
    if (progress.stellarPublicKey) {
      setWalletInput(progress.stellarPublicKey);
    }
  }, [progress.stellarPublicKey]);

  useEffect(() => {
    if (Array.isArray(progress.claimHistory) && progress.claimHistory.length > 0) {
      setClaimHistory(progress.claimHistory);
    }
  }, [progress.claimHistory]);

  useEffect(() => {
    if (!user?.uid) return;
    loadTokenClaimsFromCloud(user.uid).then((cloudClaims) => {
      if (cloudClaims.length > 0) {
        setClaimHistory((prev) => {
          const map = new Map<string, TokenClaimRecord>();
          for (const item of [...cloudClaims, ...prev]) {
            map.set(item.transactionHash || item.id, item);
          }
          return Array.from(map.values()).slice(0, 15);
        });
      }
    });
  }, [user?.uid]);

  const checkWalletTrustline = useCallback(async (pubKey: string) => {
    if (!STELLAR_PUBKEY_REGEX.test(pubKey.trim())) return;

    setTrustlineState((prev) => ({ ...prev, checking: true }));
    try {
      const res = await fetch(
        `/api/stellar/withdraw?publicKey=${encodeURIComponent(pubKey.trim())}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      setTrustlineState({
        checking: false,
        checked: true,
        hasTrustline: Boolean(data.hasTrustline),
        accountExists: Boolean(data.accountExists),
        issuerConfigured: Boolean(data.issuerConfigured),
        assetCode: data.assetCode || 'LABASCOIN',
        issuerPublicKey: data.issuerPublicKey || null,
        errorCode: data.errorCode || null,
        message: data.message || null,
      });
    } catch {
      setTrustlineState((prev) => ({
        ...prev,
        checking: false,
        checked: true,
      }));
    }
  }, []);

  useEffect(() => {
    if (linkedWallet && STELLAR_PUBKEY_REGEX.test(linkedWallet)) {
      void checkWalletTrustline(linkedWallet);
    }
  }, [linkedWallet, checkWalletTrustline]);

  const handleCopyText = (text: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  const handleSaveWalletAddress = async (publicKey: string) => {
    const cleaned = publicKey.trim().toUpperCase();
    await setStellarWallet(cleaned);
    sounds.playSuccess();
    setClaimError(null);
    void checkWalletTrustline(cleaned);

    // Auto-sponsor the 5 XLM LOBSTR requirement in the background
    if (user) {
      try {
        const idToken = await user.getIdToken();
        void fetch('/api/stellar/sponsor-trustline', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ action: 'topup', userPublicKey: cleaned }),
        });
      } catch {
        // Non-blocking background top-up
      }
    }
  };

  const handleClaimTokens = async () => {
    setClaimError(null);
    setClaimSuccess(null);

    if (!user) {
      setShowAuthModal(true);
      return;
    }

    if (!linkedWallet || !STELLAR_PUBKEY_REGEX.test(linkedWallet)) {
      setShowWalletModal(true);
      return;
    }

    if (!canMeetMinThreshold) {
      setClaimError({
        message: `Minimum conversion threshold is ${MIN_CLAIM_XP} XP (5 $LABAS).`,
        code: 'insufficient_xp',
      });
      return;
    }

    setIsClaiming(true);
    try {
      void saveProgressToCloud(user.uid, progress, user.email);

      const idToken = await user.getIdToken();
      const response = await fetch('/api/stellar/withdraw', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          stellarPublicKey: linkedWallet,
          xpToConvert: convertibleXp,
          clientXpBalance: xpBalance,
          clientInternalLabasBalance: internalLabasBalance,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        sounds.playError();
        setClaimError({
          message:
            data.error ||
            'Could not complete $LABAS withdrawal on Stellar Mainnet.',
          code: data.errorCode || null,
          issuerPublicKey: data.issuerPublicKey || trustlineState.issuerPublicKey,
          assetCode: data.assetCode || 'LABASCOIN',
        });
        return;
      }

      if (data.claimRecord) {
        applyXpClaim({
          newXpBalance: data.updatedXpBalance,
          newInternalLabasBalance: data.updatedInternalLabasBalance,
          tokensIssued: data.issuedTokenAmount,
          claimRecord: data.claimRecord,
          stellarPublicKey: linkedWallet,
          walletActivated: true,
        });
        setClaimHistory((prev) => [data.claimRecord, ...prev].slice(0, 15));
      }

      setClaimSuccess({
        transactionHash: data.transactionHash,
        explorerUrl:
          data.explorerUrl ||
          `https://stellar.expert/explorer/public/tx/${data.transactionHash}`,
        issuedTokenAmount: data.issuedTokenAmount,
        xpClaimed: data.xpClaimed,
        updatedXpBalance: data.updatedXpBalance,
      });

      try {
        confetti({
          particleCount: 70,
          spread: 60,
          origin: { y: 0.6 },
        });
      } catch {
        // Ignore confetti errors
      }
    } catch (error: unknown) {
      sounds.playError();
      setClaimError({
        message:
          error instanceof Error
            ? error.message
            : 'Network error while connecting to Stellar Mainnet conversion service.',
        code: 'network_error',
      });
    } finally {
      setIsClaiming(false);
    }
  };

  const handleTopUpLobstr = async () => {
    if (!linkedWallet || !user) return;
    setIsToppingUp(true);
    setTopUpError(null);
    setTopUpSuccess(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/stellar/sponsor-trustline', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ action: 'topup', userPublicKey: linkedWallet }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to sponsor wallet activation.');
      }
      sounds.playSuccess();
      setTopUpSuccess(
        data.funded
          ? 'Sponsored to 5 XLM on-chain! Go to LOBSTR and tap Claim now.'
          : 'Wallet already meets the 5 XLM threshold. Tap Claim in LOBSTR now.'
      );
    } catch (err: unknown) {
      sounds.playError();
      setTopUpError(err instanceof Error ? err.message : 'Failed to sponsor wallet.');
    } finally {
      setIsToppingUp(false);
    }
  };

  if (mode === 'wallet') {
    if (isNativeApp) {
      return (
        <>
          <section
            aria-label="In-App Study Coins Balance"
            className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6"
          >
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-200/70 flex items-center justify-center text-[#059669] shrink-0">
                <Coins className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold tracking-tight text-slate-900">
                  Study Coins Balance
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                  100 XP = 1 Study Coin &middot; Spend in-app on hearts and streak shields
                </p>
              </div>
            </div>

            <div className="mt-5 pt-5 border-t border-slate-100 flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                  Available Balance
                </span>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 tabular-nums">
                    {internalLabasBalance.toFixed(2)}
                  </span>
                  <span className="text-sm font-semibold text-[#059669]">Coins</span>
                </div>
              </div>

              <div className="flex flex-col items-start sm:items-end gap-1.5">
                <div className="text-xs text-slate-500 font-medium tabular-nums">
                  Earned XP:{' '}
                  <span className="font-semibold text-slate-900">{xpBalance.toLocaleString()} XP</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPerksModal(true)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-[#059669] bg-slate-50 hover:bg-emerald-50/60 border border-slate-200/80 hover:border-emerald-200/80 px-3 py-1.5 rounded-lg transition-colors duration-150 cursor-pointer"
                >
                  <span>Spend in Perks Store</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </button>
              </div>
            </div>
          </section>

          <LabasPerksModal
            isOpen={showPerksModal}
            onClose={() => setShowPerksModal(false)}
          />

          <AuthModal isOpen={showAuthModal} onClose={() => setShowAuthModal(false)} />
        </>
      );
    }

    return (
      <>
        <StellarRewardsCard
          xpBalance={xpBalance}
          internalLabasBalance={internalLabasBalance}
          claimableLabasTokens={claimableLabasTokens}
          convertibleXp={convertibleXp}
          canMeetMinThreshold={canMeetMinThreshold}
          thresholdProgressPercent={thresholdProgressPercent}
          linkedWallet={linkedWallet}
          walletActivated={walletActivated}
          isClaiming={isClaiming}
          claimError={claimError}
          claimSuccess={claimSuccess}
          claimHistory={claimHistory}
          copiedKey={copiedKey}
          isToppingUp={isToppingUp}
          topUpSuccess={topUpSuccess}
          topUpError={topUpError}
          onOpenWalletModal={() => {
            sounds.playClick();
            setWalletInput(linkedWallet || '');
            setWalletInputError(null);
            setShowWalletModal(true);
          }}
          onOpenPerksModal={() => setShowPerksModal(true)}
          onClaimTokens={handleClaimTokens}
          onTopUpLobstr={handleTopUpLobstr}
          onDismissError={() => setClaimError(null)}
          onCopyText={handleCopyText}
        />

        <StellarWalletModal
          isOpen={showWalletModal}
          onClose={() => setShowWalletModal(false)}
          onSave={handleSaveWalletAddress}
          initialAddress={linkedWallet}
        />

        <LabasPerksModal
          isOpen={showPerksModal}
          onClose={() => setShowPerksModal(false)}
        />

        <AuthModal isOpen={showAuthModal} onClose={() => setShowAuthModal(false)} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-24 md:pb-10">
      {/* 0. Clean Mobile Profile Header (Replaces cramped global status pills) */}
      <header className="md:hidden sticky top-0 z-30 h-14 px-4 bg-white/95 backdrop-blur-md border-b border-slate-200/80 flex items-center justify-between">
        <h1 className="text-lg font-bold tracking-tight text-slate-900">Profile</h1>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setShowNotificationModal(true);
            }}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors duration-150 cursor-pointer"
            aria-label="Notifications"
          >
            <BellRing className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setShowSettingsModal(true);
            }}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors duration-150 cursor-pointer"
            aria-label="Settings"
          >
            <Settings className="h-5 w-5" />
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 pt-4 sm:p-6 flex flex-col gap-3.5">
        {/* Compact Sign-In Banner when logged out (1-2 lines so stats sit above the fold) */}
        {!authLoading && !user && (
          <section
            aria-label="Sign in to LabasApp"
            className="rounded-2xl bg-white border border-slate-200/80 px-4 py-3 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 leading-snug">
                Sign in to sync your progress
              </h2>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                Save NŠA modules, streaks &amp; Aistė sessions across devices.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setShowAuthModal(true);
              }}
              className="h-10 px-4 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in</span>
            </button>
          </section>
        )}

        {/* 1. Profile Identity, Progress & Core Stats */}
        <ProfileHeader
          displayName={displayName}
          level={level}
          gems={progress.gems}
          completedCount={completedCount}
          totalCount={totalCount}
          completionPercent={completionPercent}
          tierName={tierConfig.englishName}
          tierIcon={tierConfig.icon}
          streakDays={streakDays}
          timeLearnedFormatted={formatTimeLearned(totalPracticeSeconds)}
          wordsMasteredCount={wordsMasteredCount}
          duelsWonCount={duelsWonCount}
          onOpenNotifications={() => {
            sounds.playClick();
            setShowNotificationModal(true);
          }}
          onOpenSettings={() => {
            sounds.playClick();
            setShowSettingsModal(true);
          }}
        />

        {/* 2. Clean Balance Summary Card */}
        {isNativeApp ? (
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setShowPerksModal(true);
            }}
            className="w-full text-left rounded-2xl bg-white border border-slate-200/80 hover:border-emerald-300/80 px-4 py-3.5 flex items-center justify-between gap-3 transition-colors duration-150 group cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-200/70 flex items-center justify-center text-[#059669] shrink-0">
                <Coins className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-medium text-slate-500 block leading-tight">
                  Study Coins
                </span>
                <span className="text-base font-bold text-slate-900 tabular-nums leading-snug">
                  {internalLabasBalance.toFixed(2)} Coins
                </span>
              </div>
            </div>

            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#059669] group-hover:text-emerald-700 shrink-0">
              <span>Open Perks</span>
              <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform duration-150" />
            </span>
          </button>
        ) : (
          <Link
            href="/token"
            onClick={() => sounds.playClick()}
            className="rounded-2xl bg-white border border-slate-200/80 hover:border-emerald-300/80 px-4 py-3.5 flex items-center justify-between gap-3 transition-colors duration-150 group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-200/70 flex items-center justify-center text-[#059669] shrink-0">
                <Coins className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-medium text-slate-500 block leading-tight">
                  $LABAS Balance
                </span>
                <span className="text-base font-bold text-slate-900 tabular-nums leading-snug">
                  {internalLabasBalance.toFixed(2)} $LABAS
                </span>
              </div>
            </div>

            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#059669] group-hover:text-emerald-700 shrink-0">
              <span>Open Wallet</span>
              <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform duration-150" />
            </span>
          </Link>
        )}

        {/* 3. Grouped Utility, Community & Legal List (Hairline dividers instead of floating cards) */}
        <section
          aria-label="Preferences, Community & Legal"
          className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100 overflow-hidden"
        >
          {/* Row 1: Offline Audio */}
          <OfflineAudioPackCard embedded />

          {/* Row 2: WhatsApp Community */}
          <a
            href="https://api.whatsapp.com/send?text=Labas!%20I%20am%20learning%20Lithuanian%20on%20LabasApp%20and%20would%20like%20to%20connect%20with%20other%20learners!"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              logEvent({
                eventType: 'WHATSAPP_LEAD_CLICK',
                path: '/profile',
                metadata: { placement: 'profile_community_card' },
              });
            }}
            className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors duration-150 text-xs font-semibold text-slate-700"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <MessageCircle className="h-4 w-4 text-[#059669] shrink-0" />
              <span className="truncate">Join Lithuanian Learners on WhatsApp</span>
            </span>
            <ExternalLink className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          </a>

          {/* Row 3: Privacy & Terms */}
          <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs font-medium text-slate-600">
            <div className="flex items-center gap-3">
              <Link
                href="/privacy"
                className="inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-slate-400" />
                <span>Privacy Policy</span>
              </Link>
              <span className="text-slate-200">•</span>
              <Link
                href="/terms"
                className="inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors"
              >
                <FileText className="h-3.5 w-3.5 text-slate-400" />
                <span>Terms of Service</span>
              </Link>
            </div>

            {user && (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    sounds.playClick();
                    await signOut();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
                <span className="text-slate-200">•</span>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteConfirmText('');
                    setDeleteError(null);
                    setDeleteSuccess(false);
                    setShowDeleteModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Account</span>
                </button>
              </div>
            )}
          </div>

          {deleteSuccess && (
            <div className="px-4 py-3 bg-emerald-50 text-xs font-medium text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>Your account and all cloud progress have been permanently deleted.</span>
            </div>
          )}
        </section>
      </div>

      {/* Stellar Wallet Modal (Web only) */}
      {!isNativeApp && (
        <StellarWalletModal
          isOpen={showWalletModal}
          onClose={() => setShowWalletModal(false)}
          onSave={handleSaveWalletAddress}
          initialAddress={linkedWallet}
        />
      )}

      {/* $LABAS In-App Perks & Power-Ups Store Modal */}
      <LabasPerksModal
        isOpen={showPerksModal}
        onClose={() => setShowPerksModal(false)}
      />

      {/* Settings Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-sm rounded-3xl bg-white border border-slate-200 p-6 shadow-xl relative animate-in zoom-in-95 duration-150">
            <button
              type="button"
              onClick={() => setShowSettingsModal(false)}
              className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="Close settings"
            >
              <X className="h-5 w-5" />
            </button>

            <h3 className="font-black text-slate-900 text-base mb-4">Settings</h3>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  refillHearts();
                  sounds.playSuccess();
                }}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 px-4 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Heart className="h-4 w-4 fill-white" />
                <span>Refill 5 Hearts</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (confirm('Are you sure you want to reset all XP and completed lessons?')) {
                    resetProgress();
                    sounds.playClick();
                    setShowSettingsModal(false);
                  }
                }}
                className="w-full rounded-xl border border-amber-200 py-2.5 px-4 font-bold text-amber-700 hover:bg-amber-50 text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Reset Local Progress</span>
              </button>

              {user && (
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsModal(false);
                    setDeleteConfirmText('');
                    setDeleteError(null);
                    setDeleteSuccess(false);
                    setShowDeleteModal(true);
                  }}
                  className="w-full rounded-xl border border-rose-200 bg-rose-50/60 py-2.5 px-4 font-bold text-rose-600 hover:bg-rose-100/70 text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete Account Permanently</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Permanent Account Deletion Modal (Apple Guideline 5.1.1(v) & Google Play) */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 p-6 shadow-2xl relative">
            <button
              type="button"
              disabled={isDeletingAccount}
              onClick={() => setShowDeleteModal(false)}
              className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
              aria-label="Close delete account dialog"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">Delete Account</h3>
                <p className="text-xs text-slate-500">This action is permanent and cannot be undone.</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed mb-4">
              Deleting your account permanently removes your Firebase Authentication login and all Firestore records (NŠA curriculum progress, XP, streaks, speaking exam attempts, and profile data).
            </p>

            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Type <span className="font-mono text-rose-600">DELETE</span> to confirm
            </label>
            <input
              type="text"
              value={deleteConfirmText}
              disabled={isDeletingAccount}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500 mb-3"
            />

            {deleteError && (
              <div className="mb-3 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingAccount || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                onClick={async () => {
                  setIsDeletingAccount(true);
                  setDeleteError(null);
                  try {
                    await deleteAccount();
                    resetProgress();
                    setShowDeleteModal(false);
                    setDeleteSuccess(true);
                  } catch (err) {
                    const e = err as { code?: string; message?: string };
                    if (e?.code === 'auth/requires-recent-login') {
                      setDeleteError('Please sign out and sign back in once, then tap Delete Account again.');
                    } else {
                      setDeleteError(e?.message || 'Could not delete account. Please try again.');
                    }
                  } finally {
                    setIsDeletingAccount(false);
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isDeletingAccount ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Permanently Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <NotificationModal
        isOpen={showNotificationModal}
        onClose={() => setShowNotificationModal(false)}
      />

      <AuthModal isOpen={showAuthModal} onClose={() => setShowAuthModal(false)} />
    </div>
  );
};

export default ProfileDashboard;
