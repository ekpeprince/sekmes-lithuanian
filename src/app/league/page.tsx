'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Flame,
  Zap,
  Crown,
  ChevronUp,
  ChevronDown,
  ArrowRight,
  Award,
  Info,
  Shield,
  Medal,
  Trophy,
  Gem,
  Swords,
  X,
  Lightbulb,
} from 'lucide-react';
import { useGame } from '@/context/GameContext';
import { useAuth } from '@/contexts/AuthContext';
import { LEAGUE_TIERS, LeagueTier, getLeagueTimeRemaining, getWeeklyCohort, Competitor } from '@/lib/league';
import { syncUserToLeaderboard, fetchRealLeaderboardMembers } from '@/lib/leagueSync';
import { LeagueBattleModal } from '@/components/LeagueBattleModal';
import { RealtimeBattleModal } from '@/components/RealtimeBattleModal';

const TIER_ICONS: Record<LeagueTier, React.ComponentType<{ className?: string }>> = {
  Geležis: Shield,
  Bronza: Medal,
  Sidabras: Award,
  Auksas: Trophy,
  Gintaras: Crown,
  Deimantas: Gem,
};

const TIER_SHORT_LABELS: Record<LeagueTier, string> = {
  Geležis: 'Iron',
  Bronza: 'Bronze',
  Sidabras: 'Silver',
  Auksas: 'Gold',
  Gintaras: 'Amber',
  Deimantas: 'Diamond',
};

function formatLithuanianLeagueSubtitle(rawName: string): string {
  const lower = rawName.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function LeagueContent() {
  const { progress } = useGame();
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const battleParam = searchParams.get('battle');
  const roomIdParam = searchParams.get('roomId');
  const isGuestInvite = (battleParam === 'room' || !!roomIdParam) && !!roomIdParam;

  const userAssignedTier: LeagueTier = progress.leagueTier || 'Geležis';
  const [selectedTier, setSelectedTier] = useState<LeagueTier | null>(null);
  const activeTier: LeagueTier = selectedTier ?? userAssignedTier;
  const setActiveTier = (tier: LeagueTier) => setSelectedTier(tier);
  const [realMembers, setRealMembers] = useState<Competitor[]>([]);
  const [showRewardsModal, setShowRewardsModal] = useState(false);
  const [isBattleOpen, setIsBattleOpen] = useState(() => battleParam === 'invite');
  const [realtimeRoomId, setRealtimeRoomId] = useState<string | null>(() => {
    if (isGuestInvite && roomIdParam) {
      return roomIdParam.trim().replace(/^#+/, '').toUpperCase();
    }
    return null;
  });
  const [isRealtimeHost, setIsRealtimeHost] = useState(() => {
    if (isGuestInvite && roomIdParam) {
      const cleanId = roomIdParam.trim().replace(/^#+/, '').toUpperCase();
      return typeof window !== 'undefined' && localStorage.getItem(`battle_host_${cleanId}`) === 'true';
    }
    return true;
  });
  const [isRealtimeBattleOpen, setIsRealtimeBattleOpen] = useState(() => {
    if (battleParam === 'room') return true;
    if (isGuestInvite && roomIdParam) return true;
    return false;
  });
  const [timeInfo, setTimeInfo] = useState(() => getLeagueTimeRemaining());

  const handleStartRealtimeBattle = () => {
    setRealtimeRoomId(null);
    setIsRealtimeHost(true);
    setIsRealtimeBattleOpen(true);
  };

  // Periodically refresh countdown
  useEffect(() => {
    const interval = setInterval(() => {
      setTimeInfo(getLeagueTimeRemaining());
    }, 60000);
    return () => clearInterval(interval);
  }, []);



  // Sync logged-in user to Firestore
  useEffect(() => {
    if (user?.uid) {
      syncUserToLeaderboard(
        user.uid,
        { displayName: user.displayName, photoURL: user.photoURL },
        userAssignedTier,
        progress.xp,
        progress.streak
      );
    }
  }, [user, userAssignedTier, progress.xp, progress.streak]);

  // Fetch real users from Firestore for the active tier
  useEffect(() => {
    let isMounted = true;
    fetchRealLeaderboardMembers(activeTier).then((members) => {
      if (isMounted && members.length > 0) {
        setRealMembers(members);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [activeTier]);

  const activeTierConfig = LEAGUE_TIERS[activeTier] || LEAGUE_TIERS.Geležis;
  const isViewingUserTier = activeTier === userAssignedTier;

  // Generate deterministic weekly cohort for the selected tier and merge into unified list
  const unifiedList = useMemo(() => {
    const userName = user?.displayName || (user?.email ? user.email.split('@')[0] : 'Tu (You)');
    const cohort = getWeeklyCohort(activeTier, isViewingUserTier ? progress.xp : -1, {
      name: userName,
      photoURL: user?.photoURL || undefined,
      streak: progress.streak,
    });

    let list: Competitor[];
    // If real Firestore members exist, merge them
    if (realMembers.length > 0) {
      const mergedMap = new Map<string, Competitor>();
      realMembers.forEach((m) => mergedMap.set(m.name, m));

      // Check if realMembers already has this user
      const hasRealUser = realMembers.some(
        (m) =>
          (user?.uid && m.id === `firestore_${user.uid}`) ||
          (user?.displayName && m.name === user.displayName) ||
          (user?.email && m.name === user.email.split('@')[0])
      );

      cohort.forEach((c) => {
        // Skip dummy user_active if user is already present in Firestore realMembers
        if (c.id === 'user_active' && hasRealUser) return;
        if (!mergedMap.has(c.name)) {
          mergedMap.set(c.name, c);
        }
      });
      list = Array.from(mergedMap.values());
    } else {
      list = [...cohort];
    }

    // Ensure the current user has isCurrentUser flag and deduplicate multiple matches
    let foundCurrentUser = false;
    list = list.map((c) => {
      const isCurrent =
        !foundCurrentUser &&
        (c.isCurrentUser ||
          c.isUser ||
          Boolean(user?.uid && c.id === `firestore_${user.uid}`) ||
          Boolean(user?.displayName && c.name === user.displayName) ||
          Boolean(user?.email && c.name === user.email.split('@')[0]));

      if (isCurrent) {
        foundCurrentUser = true;
        return {
          ...c,
          isUser: true,
          isCurrentUser: true,
          // Guarantee latest XP and streak from local progress
          xp: isViewingUserTier ? Math.max(c.xp, progress.xp) : c.xp,
          streak: isViewingUserTier ? Math.max(c.streak, progress.streak) : c.streak,
        };
      }
      return { ...c, isUser: false, isCurrentUser: false };
    });

    // Complete player roster unified into a single sorted array descending by XP
    list.sort((a, b) => b.xp - a.xp);

    return list.slice(0, 30).map((c, idx) => ({ ...c, rank: idx + 1 }));
  }, [activeTier, isViewingUserTier, progress.xp, progress.streak, user, realMembers]);

  // Calculate userRank dynamically
  const userRank = unifiedList.findIndex((p) => p.isCurrentUser) + 1 || 4;
  const currentUser = unifiedList.find((p) => p.isCurrentUser) || {
    id: 'user_active',
    name: user?.displayName || (user?.email ? user.email.split('@')[0] : 'Tu (You)'),
    city: 'Lietuva',
    flag: '🇱🇹',
    avatarColor: 'from-amber-400 to-orange-500',
    initials: 'TU',
    streak: Math.max(1, progress.streak || 1),
    xp: progress.xp,
    isUser: true,
    isCurrentUser: true,
    rank: userRank,
  };

  const top3 = unifiedList.slice(0, 3);
  // Start the list directly from Rank 4 so Top 3 are NOT duplicated in the list
  const listCompetitors = unifiedList.slice(3);

  const formatPodiumName = (fullName: string) => {
    const parts = fullName.trim().split(/\s+/);
    if (parts.length > 1) {
      return `${parts[0]} ${parts[1][0]}.`;
    }
    return fullName;
  };

  const ActiveTierIcon = TIER_ICONS[activeTier] || Shield;
  const totalPrizePool =
    activeTierConfig.rewards.first +
    activeTierConfig.rewards.second +
    activeTierConfig.rewards.third;
  const tierKeys = Object.keys(LEAGUE_TIERS) as LeagueTier[];
  const activeTierIndex = tierKeys.indexOf(activeTier);

  return (
    <div className="min-h-screen bg-zinc-50/70 pb-36 md:pb-24">
      {/* Clean Centered League Header & Icon Tier Progression Stepper */}
      <header className="bg-white border-b border-zinc-200/80 px-4 pt-5 pb-6 md:px-8">
        <div className="max-w-3xl mx-auto flex flex-col items-center">
          {/* Compact Icon-Based Tier Progression Bar */}
          <div className="w-full max-w-md flex items-center justify-between relative mb-5">
            {/* Subtle connecting track */}
            <div
              className="absolute top-4 left-6 right-6 h-px bg-zinc-200 pointer-events-none"
              aria-hidden="true"
            />
            {tierKeys.map((tierKey, idx) => {
              const TierIcon = TIER_ICONS[tierKey] || Shield;
              const isSelected = tierKey === activeTier;
              const isUserCurrent = tierKey === userAssignedTier;
              const isPassed = idx < activeTierIndex;

              return (
                <button
                  key={tierKey}
                  type="button"
                  onClick={() => setActiveTier(tierKey)}
                  className="relative z-10 flex flex-col items-center gap-1.5 group cursor-pointer focus:outline-none"
                  title={LEAGUE_TIERS[tierKey].englishName}
                  aria-label={LEAGUE_TIERS[tierKey].englishName}
                  aria-current={isSelected ? 'step' : undefined}
                >
                  <div
                    className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center border transition-all duration-200 ${
                      isSelected
                        ? 'bg-zinc-900 text-amber-400 border-zinc-900 shadow-sm scale-110 ring-4 ring-amber-500/15'
                        : isPassed
                        ? 'bg-zinc-100 text-zinc-700 border-zinc-300 group-hover:border-zinc-400'
                        : 'bg-white text-zinc-400 border-zinc-200 group-hover:border-zinc-300 group-hover:text-zinc-600'
                    }`}
                  >
                    <TierIcon className="w-4 h-4" />
                  </div>
                  <span
                    className={`text-[10px] font-semibold tracking-tight transition-colors ${
                      isSelected
                        ? 'text-zinc-900 font-bold'
                        : isUserCurrent
                        ? 'text-amber-700'
                        : 'text-zinc-400 group-hover:text-zinc-600'
                    }`}
                  >
                    {TIER_SHORT_LABELS[tierKey]}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Centered Title & Single Subtle Subtitle */}
          <div className="text-center">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">
              {activeTierConfig.englishName}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-zinc-500 font-medium flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5">
              <span>{formatLithuanianLeagueSubtitle(activeTierConfig.name)}</span>
              <span className="text-zinc-300">•</span>
              <span className="tabular-nums">{timeInfo.englishFormatted} left</span>
              <span className="text-zinc-300">•</span>
              <button
                type="button"
                onClick={() => setShowRewardsModal(true)}
                className="text-zinc-600 hover:text-zinc-900 underline decoration-zinc-300 underline-offset-2 transition cursor-pointer tabular-nums"
              >
                {totalPrizePool} Gems Prize Pool
              </button>
            </p>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-3xl mx-auto px-4 mt-5">
        {/* Banner if viewing another division */}
        {!isViewingUserTier && (
          <div className="mb-5 bg-white border border-zinc-200 rounded-2xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs shadow-2xs">
            <div className="flex items-center gap-2.5">
              <Info className="h-4 w-4 text-zinc-500 shrink-0" />
              <div>
                <span className="font-semibold text-zinc-900 block">
                  Viewing {activeTierConfig.englishName}
                </span>
                <span className="text-zinc-500">
                  Your current division is <strong className="text-zinc-800">{LEAGUE_TIERS[userAssignedTier].englishName}</strong>.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTier(userAssignedTier)}
              className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl font-semibold shrink-0 transition cursor-pointer"
            >
              Back to your league
            </button>
          </div>
        )}

        {/* Sleek Single-Row 1v1 Speed Battle Banner */}
        <div className="rounded-2xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 flex items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white border border-zinc-200/80 text-zinc-700 shrink-0">
              <Swords className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-semibold text-zinc-900 leading-tight truncate">
                1v1 Speed Battle
              </h4>
              <p className="text-xs text-zinc-500 truncate">
                Live multiplayer &amp; friend challenges
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleStartRealtimeBattle}
            className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 active:scale-95 text-white text-xs font-semibold transition cursor-pointer shrink-0"
          >
            Play
          </button>
        </div>

        {/* Refined Top 3 Podium Cards */}
        <section className="mb-6">
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5 items-end max-w-xl mx-auto">
            {/* 2nd Place */}
            {top3[1] && (
              <div className="bg-white border border-zinc-200/80 border-t-2 border-t-zinc-300 rounded-2xl p-3 sm:p-4 shadow-sm flex flex-col items-center text-center">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
                  <Medal className="w-3 h-3 text-zinc-400" />
                  <span>2nd</span>
                </span>
                {top3[1].photoURL ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={top3[1].photoURL} alt={top3[1].name} className="h-11 w-11 rounded-full object-cover ring-2 ring-zinc-200 mb-2.5" />
                ) : (
                  <div className={`h-11 w-11 rounded-full bg-gradient-to-br ${top3[1].avatarColor} text-white font-semibold text-xs flex items-center justify-center ring-2 ring-zinc-200 mb-2.5`}>
                    {top3[1].initials}
                  </div>
                )}
                <div className="text-xs sm:text-sm font-semibold text-zinc-900 leading-tight truncate w-full">
                  {formatPodiumName(top3[1].name)}
                </div>
                <div className="text-[11px] text-zinc-400 truncate w-full mt-0.5">
                  {top3[1].city}
                </div>
                <div className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-zinc-700 tabular-nums">
                  <Zap className="h-3 w-3 text-amber-500 fill-amber-500" />
                  <span>{top3[1].xp} XP</span>
                </div>
              </div>
            )}

            {/* 1st Place (Center & Slightly Elevated) */}
            {top3[0] && (
              <div className="bg-white border border-zinc-200/90 border-t-2 border-t-amber-400 rounded-2xl p-3.5 sm:p-5 shadow-sm flex flex-col items-center text-center -mt-3">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-600 mb-2">
                  <Crown className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                  <span>1st</span>
                </span>
                {top3[0].photoURL ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={top3[0].photoURL} alt={top3[0].name} className="h-13 w-13 rounded-full object-cover ring-2 ring-amber-400/70 mb-2.5" />
                ) : (
                  <div className={`h-13 w-13 rounded-full bg-gradient-to-br ${top3[0].avatarColor} text-white font-semibold text-sm flex items-center justify-center ring-2 ring-amber-400/70 mb-2.5`}>
                    {top3[0].initials}
                  </div>
                )}
                <div className="text-xs sm:text-sm font-bold text-zinc-900 leading-tight truncate w-full">
                  {formatPodiumName(top3[0].name)}
                </div>
                <div className="text-[11px] text-zinc-400 truncate w-full mt-0.5">
                  {top3[0].city}
                </div>
                <div className="mt-2.5 inline-flex items-center gap-1 text-xs font-bold text-zinc-900 tabular-nums">
                  <Zap className="h-3.5 w-3.5 text-amber-500 fill-amber-500" />
                  <span>{top3[0].xp} XP</span>
                </div>
              </div>
            )}

            {/* 3rd Place */}
            {top3[2] && (
              <div className="bg-white border border-zinc-200/80 border-t-2 border-t-amber-700/60 rounded-2xl p-3 sm:p-4 shadow-sm flex flex-col items-center text-center">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-800/70 mb-2">
                  <Medal className="w-3 h-3 text-amber-700/70" />
                  <span>3rd</span>
                </span>
                {top3[2].photoURL ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={top3[2].photoURL} alt={top3[2].name} className="h-11 w-11 rounded-full object-cover ring-2 ring-amber-700/30 mb-2.5" />
                ) : (
                  <div className={`h-11 w-11 rounded-full bg-gradient-to-br ${top3[2].avatarColor} text-white font-semibold text-xs flex items-center justify-center ring-2 ring-amber-700/30 mb-2.5`}>
                    {top3[2].initials}
                  </div>
                )}
                <div className="text-xs sm:text-sm font-semibold text-zinc-900 leading-tight truncate w-full">
                  {formatPodiumName(top3[2].name)}
                </div>
                <div className="text-[11px] text-zinc-400 truncate w-full mt-0.5">
                  {top3[2].city}
                </div>
                <div className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-zinc-700 tabular-nums">
                  <Zap className="h-3 w-3 text-amber-500 fill-amber-500" />
                  <span>{top3[2].xp} XP</span>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Promotion & Demotion Zone Header */}
        <div className="flex items-center justify-between text-xs font-semibold text-zinc-500 px-1 mb-2.5">
          <div className="flex items-center gap-1 text-emerald-700">
            <ChevronUp className="h-3.5 w-3.5" />
            <span>{activeTier === 'Deimantas' ? 'Top 3 Champions' : 'Top 3 Promoted'}</span>
          </div>
          <div className="flex items-center gap-1 text-rose-500">
            <ChevronDown className="h-3.5 w-3.5" />
            <span>{activeTier === 'Geležis' ? 'Starter Division' : 'Bottom 5 Demoted'}</span>
          </div>
        </div>

        {/* Learner Cohort List (Starting cleanly from Rank 4) */}
        <div className="space-y-1.5">
          {listCompetitors.map((item) => {
            const isUserRow =
              item.isCurrentUser ||
              item.isUser ||
              Boolean(user?.uid && item.id === `firestore_${user.uid}`) ||
              Boolean(user?.displayName && item.name === user.displayName) ||
              Boolean(user?.email && item.name === user.email.split('@')[0]);
            const isDemotion = activeTier !== 'Geležis' && item.rank >= 26;

            return (
              <div
                key={item.id}
                className={`flex items-center justify-between px-3.5 py-3 rounded-2xl border transition-all ${
                  isUserRow
                    ? 'bg-emerald-50/60 border-emerald-300/80'
                    : isDemotion
                    ? 'bg-white border-rose-200/60 hover:bg-rose-50/20'
                    : 'bg-white border-zinc-200/80 hover:border-zinc-300'
                }`}
              >
                {/* Left: Dynamic Rank, Avatar, Name, City */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-6 text-center shrink-0">
                    <span className="text-xs font-semibold text-zinc-400 tabular-nums">
                      {item.rank}
                    </span>
                  </div>

                  {/* Avatar */}
                  <div className="relative shrink-0">
                    {item.photoURL ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={item.photoURL} alt={item.name} className="h-9 w-9 rounded-full object-cover" />
                    ) : (
                      <div className={`h-9 w-9 rounded-full bg-gradient-to-br ${item.avatarColor} text-white font-semibold text-xs flex items-center justify-center`}>
                        {item.initials}
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className={`text-sm font-semibold truncate ${isUserRow ? 'text-emerald-950' : 'text-zinc-900'}`}>
                        {item.name}
                      </span>
                      {isUserRow && (
                        <span className="text-[10px] font-bold bg-emerald-600 text-white px-1.5 py-0.5 rounded-md">
                          You
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400 mt-0.5">
                      <span className="truncate">{item.city}</span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-0.5 text-zinc-500 tabular-nums">
                        <Flame className="h-3 w-3 text-orange-500 shrink-0" />
                        {item.streak}d
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right: Demotion Tag & Tabular XP */}
                <div className="flex items-center gap-2 shrink-0">
                  {isDemotion && (
                    <span className="hidden sm:inline text-[10px] font-semibold uppercase tracking-wider text-rose-600 bg-rose-50 border border-rose-200/80 px-2 py-0.5 rounded-lg">
                      Demoted
                    </span>
                  )}

                  <div className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-zinc-800 tabular-nums">
                    <Zap className="h-3.5 w-3.5 text-amber-500 fill-amber-500 shrink-0" />
                    <span>{item.xp} XP</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Motivation Card */}
        <div className="mt-6 rounded-2xl bg-zinc-900 p-5 text-white shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold">Want to rank higher?</h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Complete lessons or practice in the Gym to earn bonus XP.
            </p>
          </div>
          <Link
            href="/practice"
            className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-xl font-semibold text-xs transition shrink-0"
          >
            <span>Practice</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </main>

      {/* Sleek Minimal Sticky Bottom User Bar */}
      <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] md:bottom-5 left-0 right-0 z-30 max-w-3xl mx-auto px-4 pointer-events-none">
        <div className="pointer-events-auto bg-[#0E1114]/95 backdrop-blur-md text-white border border-white/10 rounded-2xl px-4 py-2.5 shadow-xl flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2 text-xs sm:text-sm font-semibold tabular-nums truncate">
            <span className="text-zinc-300">Rank #{userRank}</span>
            <span className="text-zinc-600">•</span>
            <span className="text-white">You</span>
            <span className="text-zinc-600">•</span>
            <span className="text-emerald-400">{currentUser.xp} XP</span>
          </div>

          <Link
            href="/practice"
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition shrink-0"
          >
            <Zap className="h-3.5 w-3.5 fill-current" />
            <span>Earn XP</span>
          </Link>
        </div>
      </div>

      {/* Rewards Breakdown Modal (Zero Raw Emojis) */}
      {showRewardsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl border border-zinc-200">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3.5 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-zinc-900 text-amber-400 flex items-center justify-center shrink-0">
                  <ActiveTierIcon className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-zinc-900">
                    {activeTierConfig.englishName} Prizes
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Tournament ends Sunday 23:59
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRewardsModal(false)}
                className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200/80 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                    <Crown className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-zinc-900">1st Place</h4>
                    <p className="text-[11px] text-zinc-500">Champion + Promotion</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-zinc-900 tabular-nums">
                  <Gem className="w-3.5 h-3.5 text-sky-500" />
                  <span>+{activeTierConfig.rewards.first} Gems</span>
                </span>
              </div>

              <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200/80 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-zinc-200/70 text-zinc-600 flex items-center justify-center">
                    <Medal className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-zinc-900">2nd Place</h4>
                    <p className="text-[11px] text-zinc-500">Silver + Promotion</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-zinc-900 tabular-nums">
                  <Gem className="w-3.5 h-3.5 text-sky-500" />
                  <span>+{activeTierConfig.rewards.second} Gems</span>
                </span>
              </div>

              <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200/80 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-100/60 text-amber-800 flex items-center justify-center">
                    <Medal className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-zinc-900">3rd Place</h4>
                    <p className="text-[11px] text-zinc-500">Bronze + Promotion</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-zinc-900 tabular-nums">
                  <Gem className="w-3.5 h-3.5 text-sky-500" />
                  <span>+{activeTierConfig.rewards.third} Gems</span>
                </span>
              </div>
            </div>

            <div className="mt-4 p-3 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-900 text-xs flex items-start gap-2 leading-relaxed">
              <Lightbulb className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>How to promote:</strong> Complete daily lessons and practice in the Gym to finish in the Top 3 by Sunday.
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowRewardsModal(false)}
              className="w-full mt-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold transition cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* 5-Round 1v1 Battle Modal (Matchmaking / AI Speed Battle) */}
      <LeagueBattleModal
        isOpen={isBattleOpen}
        onClose={() => setIsBattleOpen(false)}
        activeTier={activeTierConfig.name}
        tier={activeTier}
        competitors={unifiedList}
        onChallengeFriend={() => {
          setIsBattleOpen(false);
          setRealtimeRoomId(null);
          setIsRealtimeBattleOpen(true);
        }}
      />

      {/* Real-time 1v1 Battle Room Modal (Live Room Lobby & Synchronized Play) */}
      <RealtimeBattleModal
        isOpen={isRealtimeBattleOpen}
        onClose={() => {
          setIsRealtimeBattleOpen(false);
          setRealtimeRoomId(null);
          if (typeof window !== 'undefined' && window.location.search) {
            window.history.replaceState({}, '', window.location.pathname);
          }
        }}
        tierName={activeTierConfig.name}
        initialRoomId={realtimeRoomId || roomIdParam}
        isHostInitial={isRealtimeHost}
        onPlayQuickMatch={() => {
          setIsRealtimeBattleOpen(false);
          setIsBattleOpen(true);
        }}
        onPlayBot={() => {
          setIsRealtimeBattleOpen(false);
          setIsBattleOpen(true);
        }}
      />


    </div>
  );
}

export default function LeaguePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <LeagueContent />
    </Suspense>
  );
}
