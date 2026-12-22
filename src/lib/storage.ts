import { UserProgress, MistakeItem, Quest, LeagueTier, TokenClaimRecord } from '@/types/lesson';

const STORAGE_KEY = 'sekmes_user_progress_v1';

export const DEFAULT_QUESTS: Quest[] = [
  {
    id: 'quest-lesson',
    title: 'Daily Lesson',
    englishTitle: 'Daily Lesson',
    description: 'Complete 1 daily lesson',
    englishDescription: 'Complete 1 daily lesson',
    icon: '📖',
    current: 0,
    target: 1,
    rewardXp: 20,
    rewardGems: 10,
    completed: false,
    claimed: false,
  },
  {
    id: 'quest-xp',
    title: 'Energy Boost',
    englishTitle: 'Energy Boost',
    description: 'Earn 50 XP',
    englishDescription: 'Earn 50 XP',
    icon: '⚡',
    current: 0,
    target: 50,
    rewardXp: 30,
    rewardGems: 15,
    completed: false,
    claimed: false,
  },
  {
    id: 'quest-drill',
    title: 'Speed Master',
    englishTitle: 'Speed Master',
    description: 'Try 60s Speed Drill',
    englishDescription: 'Try 60s Speed Drill',
    icon: '⏱️',
    current: 0,
    target: 1,
    rewardXp: 25,
    rewardGems: 10,
    completed: false,
    claimed: false,
  },
  {
    id: 'quest-mistakes',
    title: 'Mistake Cleaner',
    englishTitle: 'Mistake Cleaner',
    description: 'Clear a mistake from your mistake bank',
    englishDescription: 'Clear a mistake from your mistake bank',
    icon: '🎯',
    current: 0,
    target: 1,
    rewardXp: 15,
    rewardGems: 5,
    completed: false,
    claimed: false,
  },
];

/**
 * Returns the current date in the user's local calendar timezone as YYYY-MM-DD.
 * Prevents UTC midnight drift where toISOString() resets daily quotas
 * in the evening for Western timezones or late at night for Eastern timezones.
 */
export function getLocalDateString(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const DEFAULT_PROGRESS: UserProgress = {
  xp: 0,
  hearts: 5,
  maxHearts: 5,
  streak: 1,
  completedLessons: [],
  lastActiveDate: getLocalDateString(),
  soundEnabled: true,
  gems: 120,
  voiceGender: 'male',
  mistakesBank: [],
  quests: DEFAULT_QUESTS,
  leagueTier: 'Geležis',
  leagueRank: 1,
  speedDrillHighScore: 0,
  streakFreezes: 1,
  mysteryChestClaimedDate: undefined,
  totalPracticeSeconds: 0,
  activeMinutesToday: 0,
  activeSecondsToday: 0,
  activeMinutesDate: getLocalDateString(),
  dailyXp: 0,
  dailyXpDate: getLocalDateString(),
  lastQuestResetDate: getLocalDateString(),
  duelsWonCount: 0,
  wordsMasteredCount: 0,
  stellarPublicKey: null,
  xpBalance: 0,
  internalLabasBalance: 0,
  walletActivated: false,
  lifetimeXpEarned: 0,
  streakDays: 1,
  lastClaimTimestamp: null,
  totalLabasClaimed: 0,
  voiceDrillsCompleted: 0,
  claimHistory: [],
};

export function calculateInternalLabas(xpBalance: number): number {
  return Number((Math.max(0, xpBalance) / 100).toFixed(4));
}

export function getStoredProgress(): UserProgress {
  if (typeof window === 'undefined') {
    return DEFAULT_PROGRESS;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      saveProgress(DEFAULT_PROGRESS);
      return DEFAULT_PROGRESS;
    }
    const parsed = JSON.parse(raw) as Partial<UserProgress>;
    const today = getLocalDateString();

    // Determine if a new calendar day has arrived.
    // If lastQuestResetDate is absent, fallback to lastActiveDate, or check if
    // a returning legacy user has existing quest progress from a prior session.
    let isNewDay = false;
    if (parsed.lastQuestResetDate) {
      isNewDay = parsed.lastQuestResetDate !== today;
    } else if (parsed.lastActiveDate) {
      isNewDay = parsed.lastActiveDate !== today;
    } else {
      // Legacy user with stored quest completions from an older version with no recorded dates
      const hasLegacyQuestProgress = Array.isArray(parsed.quests) &&
        parsed.quests.some(q => q.current > 0 || q.completed || q.claimed);
      if (hasLegacyQuestProgress) {
        isNewDay = true;
      }
    }

    // Reset daily quests if a new calendar day has arrived
    const questsToUse = isNewDay
      ? DEFAULT_QUESTS.map(q => ({ ...q, current: 0, completed: false, claimed: false }))
      : (Array.isArray(parsed.quests) && parsed.quests.length > 0 ? parsed.quests : DEFAULT_QUESTS);

    // Reset daily counters if a new calendar day has arrived
    const activeMinutesToday = parsed.activeMinutesDate === today ? (parsed.activeMinutesToday || 0) : 0;
    const activeSecondsToday = parsed.activeMinutesDate === today ? (parsed.activeSecondsToday || 0) : 0;
    const dailyXp = parsed.dailyXpDate === today ? (parsed.dailyXp || 0) : 0;

    // Check if streak was broken due to inactivity on a new calendar day
    let streakToUse = typeof parsed.streak === 'number' ? parsed.streak : 1;
    const streakFreezesToUse = typeof parsed.streakFreezes === 'number' ? parsed.streakFreezes : 1;
    if (parsed.lastActiveDate) {
      const lastDate = new Date(parsed.lastActiveDate);
      const currentDate = new Date(today);
      const diffDays = Math.round((currentDate.getTime() - lastDate.getTime()) / (1000 * 3600 * 24));
      if (!isNaN(diffDays)) {
        if (diffDays > 2 || (diffDays === 2 && streakFreezesToUse <= 0)) {
          streakToUse = 1;
        }
      }
    }

    const merged: UserProgress = {
      ...DEFAULT_PROGRESS,
      ...parsed,
      // Ensure valid heart counts and arrays
      completedLessons: Array.isArray(parsed.completedLessons) ? parsed.completedLessons : [],
      hearts: typeof parsed.hearts === 'number' ? Math.min(5, Math.max(0, parsed.hearts)) : 5,
      mistakesBank: Array.isArray(parsed.mistakesBank) ? parsed.mistakesBank : [],
      quests: questsToUse,
      leagueTier: parsed.leagueTier || getLeagueTierByXp(parsed.xp || 0),
      speedDrillHighScore: parsed.speedDrillHighScore || 0,
      streak: streakToUse,
      streakFreezes: streakFreezesToUse,
      mysteryChestClaimedDate: parsed.mysteryChestClaimedDate,
      totalPracticeSeconds: parsed.totalPracticeSeconds || 0,
      activeMinutesToday,
      activeSecondsToday,
      activeMinutesDate: today,
      dailyXp,
      dailyXpDate: today,
      lastQuestResetDate: today,
      duelsWonCount: parsed.duelsWonCount || 0,
      wordsMasteredCount: parsed.wordsMasteredCount || 0,
      stellarPublicKey: parsed.stellarPublicKey ?? null,
      xpBalance: typeof parsed.xpBalance === 'number' ? parsed.xpBalance : (parsed.xp || 0),
      internalLabasBalance:
        typeof parsed.internalLabasBalance === 'number'
          ? Math.max(
              parsed.internalLabasBalance,
              calculateInternalLabas(
                typeof parsed.xpBalance === 'number' ? parsed.xpBalance : (parsed.xp || 0)
              )
            )
          : calculateInternalLabas(
              typeof parsed.xpBalance === 'number' ? parsed.xpBalance : (parsed.xp || 0)
            ),
      walletActivated: Boolean(parsed.walletActivated),
      lifetimeXpEarned: Math.max(
        parsed.lifetimeXpEarned || 0,
        typeof parsed.xpBalance === 'number' ? parsed.xpBalance : (parsed.xp || 0),
        parsed.xp || 0
      ),
      streakDays: streakToUse,
      lastClaimTimestamp: parsed.lastClaimTimestamp ?? null,
      totalLabasClaimed: parsed.totalLabasClaimed || 0,
      voiceDrillsCompleted: parsed.voiceDrillsCompleted || 0,
      claimHistory: Array.isArray(parsed.claimHistory) ? parsed.claimHistory : [],
    };

    // Ensure state is persisted to localStorage whenever a new calendar day arrives OR if
    // tracking dates (lastQuestResetDate, dailyXpDate, activeMinutesDate) were missing from storage
    const needsSave =
      isNewDay ||
      !parsed.lastQuestResetDate ||
      parsed.dailyXpDate !== today ||
      parsed.activeMinutesDate !== today;

    if (needsSave) {
      saveProgress(merged);
    }

    return merged;
  } catch {
    return DEFAULT_PROGRESS;
  }
}

export function saveProgress(progress: UserProgress): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    window.dispatchEvent(new Event('sekmes-progress-updated'));
  } catch (err) {
    console.error('Failed to save progress to localStorage', err);
  }
}

export function deductHeart(): UserProgress {
  const current = getStoredProgress();
  const nextHearts = Math.max(0, current.hearts - 1);
  const updated: UserProgress = {
    ...current,
    hearts: nextHearts,
  };
  saveProgress(updated);
  return updated;
}

export function refillHearts(): UserProgress {
  const current = getStoredProgress();
  const updated: UserProgress = {
    ...current,
    hearts: current.maxHearts || 5,
  };
  saveProgress(updated);
  return updated;
}

export function getLeagueTierByXp(xp: number): LeagueTier {
  if (xp >= 2500) return 'Deimantas';
  if (xp >= 1500) return 'Gintaras';
  if (xp >= 800) return 'Auksas';
  if (xp >= 400) return 'Sidabras';
  if (xp >= 150) return 'Bronza';
  return 'Geležis';
}

export function completeLesson(lessonId: string, xpEarned: number): UserProgress {
  const current = getStoredProgress();
  const today = getLocalDateString();
  
  // Calculate streak & check freeze protection
  let newStreak = current.streak;
  let remainingFreezes = current.streakFreezes ?? 1;

  if (current.lastActiveDate !== today) {
    const lastDate = new Date(current.lastActiveDate);
    const currentDate = new Date(today);
    const diffDays = Math.round((currentDate.getTime() - lastDate.getTime()) / (1000 * 3600 * 24));
    if (diffDays === 1) {
      newStreak += 1;
    } else if (diffDays === 2 && remainingFreezes > 0) {
      // Streak freeze protects 1 missed day!
      remainingFreezes -= 1;
      newStreak += 1;
    } else if (diffDays > 1 || isNaN(diffDays)) {
      newStreak = 1;
    }
  }

  const completedLessons = current.completedLessons.includes(lessonId)
    ? current.completedLessons
    : [...current.completedLessons, lessonId];

  const nextXp = current.xp + xpEarned;

  // Update daily quests
  const updatedQuests = (current.quests || DEFAULT_QUESTS).map(q => {
    if (q.id === 'quest-lesson') {
      const nextCurr = Math.min(q.target, q.current + 1);
      return { ...q, current: nextCurr, completed: nextCurr >= q.target };
    }
    if (q.id === 'quest-xp') {
      const nextCurr = Math.min(q.target, q.current + xpEarned);
      return { ...q, current: nextCurr, completed: nextCurr >= q.target };
    }
    return q;
  });

  const currentDailyXp = current.dailyXpDate === today ? (current.dailyXp || 0) : 0;
  const nextDailyXp = currentDailyXp + xpEarned;

  const nextXpBalance = (current.xpBalance ?? current.xp) + xpEarned;
  const updated: UserProgress = {
    ...current,
    xp: nextXp,
    xpBalance: nextXpBalance,
    internalLabasBalance: calculateInternalLabas(nextXpBalance),
    lifetimeXpEarned: Math.max(current.lifetimeXpEarned ?? current.xp, current.xp) + xpEarned,
    dailyXp: nextDailyXp,
    dailyXpDate: today,
    gems: (current.gems || 0) + 15,
    streak: Math.max(1, newStreak),
    streakDays: Math.max(1, newStreak),
    streakFreezes: remainingFreezes,
    completedLessons,
    lastActiveDate: today,
    quests: updatedQuests,
    leagueTier: getLeagueTierByXp(Math.max(current.lifetimeXpEarned ?? current.xp, nextXp)),
  };

  saveProgress(updated);
  return updated;
}

// Record an exercise mistake into user's mistakes bank
export function recordMistake(mistake: Omit<MistakeItem, 'timestamp'>): UserProgress {
  const current = getStoredProgress();
  const existing = current.mistakesBank || [];

  // Strip explicit undefined values so Firestore cloud sync never rejects the document
  const cleanedMistake = Object.fromEntries(
    Object.entries(mistake).filter(([, value]) => value !== undefined)
  ) as Omit<MistakeItem, 'timestamp'>;

  const newEntry: MistakeItem = {
    ...cleanedMistake,
    timestamp: Date.now(),
  };

  // Deduplicate by exercise ID and refresh existing entries to the front
  const remaining = existing.filter((m) => m.id !== mistake.id);

  const updated: UserProgress = {
    ...current,
    mistakesBank: [newEntry, ...remaining].slice(0, 50), // keep top 50
  };

  saveProgress(updated);
  return updated;
}

// Remove or resolve a mistake from bank
export function resolveMistake(id: string): UserProgress {
  const current = getStoredProgress();
  const updatedBank = (current.mistakesBank || []).filter(m => m.id !== id);
  const today = getLocalDateString();
  const earnedXp = 5;
  const nextXp = current.xp + earnedXp;
  const currentDailyXp = current.dailyXpDate === today ? (current.dailyXp || 0) : 0;
  const nextDailyXp = currentDailyXp + earnedXp;

  // Update mistake quest and XP quest
  const updatedQuests = (current.quests || DEFAULT_QUESTS).map(q => {
    if (q.id === 'quest-mistakes') {
      const nextCurr = Math.min(q.target, q.current + 1);
      return { ...q, current: nextCurr, completed: nextCurr >= q.target };
    }
    if (q.id === 'quest-xp') {
      const nextCurr = Math.min(q.target, q.current + earnedXp);
      return { ...q, current: nextCurr, completed: nextCurr >= q.target };
    }
    return q;
  });

  const nextXpBalance = (current.xpBalance ?? current.xp) + earnedXp;
  const updated: UserProgress = {
    ...current,
    mistakesBank: updatedBank,
    quests: updatedQuests,
    xp: nextXp,
    xpBalance: nextXpBalance,
    internalLabasBalance: calculateInternalLabas(nextXpBalance),
    lifetimeXpEarned: Math.max(current.lifetimeXpEarned ?? current.xp, current.xp) + earnedXp,
    dailyXp: nextDailyXp,
    dailyXpDate: today,
    leagueTier: getLeagueTierByXp(Math.max(current.lifetimeXpEarned ?? current.xp, nextXp)),
  };

  saveProgress(updated);
  return updated;
}

// Record speed drill high score
export function recordSpeedDrillScore(score: number): UserProgress {
  const current = getStoredProgress();
  const today = getLocalDateString();
  const nextHigh = Math.max(current.speedDrillHighScore || 0, score);
  const earnedXp = Math.round(score / 2);
  const nextXp = current.xp + earnedXp;
  const currentDailyXp = current.dailyXpDate === today ? (current.dailyXp || 0) : 0;
  const nextDailyXp = currentDailyXp + earnedXp;

  const updatedQuests = (current.quests || DEFAULT_QUESTS).map(q => {
    if (q.id === 'quest-drill') {
      const nextCurr = Math.min(q.target, q.current + 1);
      return { ...q, current: nextCurr, completed: nextCurr >= q.target };
    }
    if (q.id === 'quest-xp') {
      const nextCurr = Math.min(q.target, q.current + earnedXp);
      return { ...q, current: nextCurr, completed: nextCurr >= q.target };
    }
    return q;
  });

  const nextXpBalance = (current.xpBalance ?? current.xp) + earnedXp;
  const updated: UserProgress = {
    ...current,
    speedDrillHighScore: nextHigh,
    quests: updatedQuests,
    xp: nextXp,
    xpBalance: nextXpBalance,
    internalLabasBalance: calculateInternalLabas(nextXpBalance),
    lifetimeXpEarned: Math.max(current.lifetimeXpEarned ?? current.xp, current.xp) + earnedXp,
    dailyXp: nextDailyXp,
    dailyXpDate: today,
    leagueTier: getLeagueTierByXp(Math.max(current.lifetimeXpEarned ?? current.xp, nextXp)),
  };

  saveProgress(updated);
  return updated;
}

// Claim reward for a completed quest
export function claimQuestReward(questId: string): UserProgress {
  const current = getStoredProgress();
  let xpToAdd = 0;
  let gemsToAdd = 0;

  const updatedQuests = (current.quests || DEFAULT_QUESTS).map(q => {
    if (q.id === questId && q.completed && !q.claimed) {
      xpToAdd = q.rewardXp;
      gemsToAdd = q.rewardGems;
      return { ...q, claimed: true };
    }
    return q;
  });

  const nextXp = current.xp + xpToAdd;
  const nextXpBalance = (current.xpBalance ?? current.xp) + xpToAdd;
  const updated: UserProgress = {
    ...current,
    xp: nextXp,
    xpBalance: nextXpBalance,
    internalLabasBalance: calculateInternalLabas(nextXpBalance),
    lifetimeXpEarned: Math.max(current.lifetimeXpEarned ?? current.xp, current.xp) + xpToAdd,
    gems: current.gems + gemsToAdd,
    quests: updatedQuests,
    leagueTier: getLeagueTierByXp(Math.max(current.lifetimeXpEarned ?? current.xp, nextXp)),
  };

  saveProgress(updated);
  return updated;
}

// Claim Mystery Reward Chest when daily quests are completed
export function claimMysteryChest(): {
  progress: UserProgress;
  reward: { xp: number; gems: number; streakFreeze: boolean };
} {
  const current = getStoredProgress();
  const today = getLocalDateString();
  const bonusXp = 50;
  const bonusGems = 25;
  const streakFreezeAwarded = true;
  const nextXp = current.xp + bonusXp;
  const nextXpBalance = (current.xpBalance ?? current.xp) + bonusXp;

  const updated: UserProgress = {
    ...current,
    xp: nextXp,
    xpBalance: nextXpBalance,
    internalLabasBalance: calculateInternalLabas(nextXpBalance),
    lifetimeXpEarned: Math.max(current.lifetimeXpEarned ?? current.xp, current.xp) + bonusXp,
    gems: current.gems + bonusGems,
    streakFreezes: (current.streakFreezes ?? 1) + 1,
    mysteryChestClaimedDate: today,
    leagueTier: getLeagueTierByXp(Math.max(current.lifetimeXpEarned ?? current.xp, nextXp)),
  };

  saveProgress(updated);
  return {
    progress: updated,
    reward: { xp: bonusXp, gems: bonusGems, streakFreeze: streakFreezeAwarded },
  };
}

export function addPracticeSeconds(seconds: number): UserProgress {
  const current = getStoredProgress();
  const today = getLocalDateString();
  const totalSeconds = (current.totalPracticeSeconds || 0) + seconds;
  const prevActiveSec = current.activeMinutesDate === today
    ? (current.activeSecondsToday || (current.activeMinutesToday || 0) * 60)
    : 0;
  const newActiveSec = prevActiveSec + seconds;
  const newActiveMin = Math.floor(newActiveSec / 60);

  const updated: UserProgress = {
    ...current,
    totalPracticeSeconds: totalSeconds,
    activeMinutesToday: newActiveMin,
    activeSecondsToday: newActiveSec,
    activeMinutesDate: today,
  };
  saveProgress(updated);
  return updated;
}

export function addXpStorage(amount: number): UserProgress {
  const current = getStoredProgress();
  const today = getLocalDateString();
  const currentDailyXp = current.dailyXpDate === today ? (current.dailyXp || 0) : 0;
  const nextXp = current.xp + amount;
  const nextDailyXp = currentDailyXp + amount;

  // Advance daily quest for XP
  const updatedQuests = (current.quests || DEFAULT_QUESTS).map((q) => {
    if (q.id === 'quest-xp') {
      const nextCurr = Math.min(q.target, q.current + amount);
      return { ...q, current: nextCurr, completed: nextCurr >= q.target };
    }
    return q;
  });

  const nextXpBalance = (current.xpBalance ?? current.xp) + amount;
  const updated: UserProgress = {
    ...current,
    xp: nextXp,
    xpBalance: nextXpBalance,
    internalLabasBalance: calculateInternalLabas(nextXpBalance),
    lifetimeXpEarned: Math.max(current.lifetimeXpEarned ?? current.xp, current.xp) + amount,
    dailyXp: nextDailyXp,
    dailyXpDate: today,
    quests: updatedQuests,
    leagueTier: getLeagueTierByXp(Math.max(current.lifetimeXpEarned ?? current.xp, nextXp)),
  };

  saveProgress(updated);
  return updated;
}

export function recordBattleResult(earnedXp: number, isWin: boolean): UserProgress {
  const current = getStoredProgress();
  const today = getLocalDateString();
  const currentDailyXp = current.dailyXpDate === today ? (current.dailyXp || 0) : 0;
  const nextXp = current.xp + earnedXp;
  const nextDailyXp = currentDailyXp + earnedXp;

  // Advance daily quest for XP
  const updatedQuests = (current.quests || DEFAULT_QUESTS).map((q) => {
    if (q.id === 'quest-xp') {
      const nextCurr = Math.min(q.target, q.current + earnedXp);
      return { ...q, current: nextCurr, completed: nextCurr >= q.target };
    }
    return q;
  });

  const nextXpBalance = (current.xpBalance ?? current.xp) + earnedXp;
  const updated: UserProgress = {
    ...current,
    xp: nextXp,
    xpBalance: nextXpBalance,
    internalLabasBalance: calculateInternalLabas(nextXpBalance),
    lifetimeXpEarned: Math.max(current.lifetimeXpEarned ?? current.xp, current.xp) + earnedXp,
    dailyXp: nextDailyXp,
    dailyXpDate: today,
    quests: updatedQuests,
    leagueTier: getLeagueTierByXp(Math.max(current.lifetimeXpEarned ?? current.xp, nextXp)),
    duelsWonCount: isWin ? (current.duelsWonCount || 0) + 1 : (current.duelsWonCount || 0),
  };

  saveProgress(updated);
  return updated;
}

export function setStellarWalletStorage(stellarPublicKey: string | null): UserProgress {
  const current = getStoredProgress();
  const updated: UserProgress = {
    ...current,
    stellarPublicKey: stellarPublicKey ? stellarPublicKey.trim() : null,
  };
  saveProgress(updated);
  return updated;
}

export function applyXpClaimToStorage(params: {
  newXpBalance: number;
  newInternalLabasBalance?: number;
  tokensIssued: number;
  claimRecord: TokenClaimRecord;
  stellarPublicKey: string;
  walletActivated?: boolean;
}): UserProgress {
  const current = getStoredProgress();
  const existingHistory = Array.isArray(current.claimHistory) ? current.claimHistory : [];
  const nextInternalLabas =
    typeof params.newInternalLabasBalance === 'number'
      ? params.newInternalLabasBalance
      : calculateInternalLabas(params.newXpBalance);
  const updated: UserProgress = {
    ...current,
    xp: params.newXpBalance,
    xpBalance: params.newXpBalance,
    internalLabasBalance: nextInternalLabas,
    walletActivated: params.walletActivated ?? true,
    lifetimeXpEarned: Math.max(current.lifetimeXpEarned ?? current.xp, current.xp),
    stellarPublicKey: params.stellarPublicKey,
    lastClaimTimestamp: params.claimRecord.timestamp,
    totalLabasClaimed: Number(((current.totalLabasClaimed || 0) + params.tokensIssued).toFixed(4)),
    claimHistory: [params.claimRecord, ...existingHistory].slice(0, 25),
  };
  saveProgress(updated);
  return updated;
}

export function recordVoiceDrillStorage(xpEarned: number = 15): UserProgress {
  const current = getStoredProgress();
  const today = getLocalDateString();
  const currentDailyXp = current.dailyXpDate === today ? (current.dailyXp || 0) : 0;
  const nextXp = current.xp + xpEarned;
  const nextDailyXp = currentDailyXp + xpEarned;

  const nextXpBalance = (current.xpBalance ?? current.xp) + xpEarned;
  const updated: UserProgress = {
    ...current,
    xp: nextXp,
    xpBalance: nextXpBalance,
    internalLabasBalance: calculateInternalLabas(nextXpBalance),
    lifetimeXpEarned: Math.max(current.lifetimeXpEarned ?? current.xp, current.xp) + xpEarned,
    dailyXp: nextDailyXp,
    dailyXpDate: today,
    voiceDrillsCompleted: (current.voiceDrillsCompleted || 0) + 1,
    leagueTier: getLeagueTierByXp(Math.max(current.lifetimeXpEarned ?? current.xp, nextXp)),
  };
  saveProgress(updated);
  return updated;
}

export function recordDuelWin(): UserProgress {
  const current = getStoredProgress();
  const updated: UserProgress = {
    ...current,
    duelsWonCount: (current.duelsWonCount || 0) + 1,
  };
  saveProgress(updated);
  return updated;
}

export function formatTimeLearned(seconds: number): string {
  if (!seconds || seconds <= 0) return '0m';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${Math.max(1, minutes)}m`;
}

/**
 * Deducts $LABAS from internalLabasBalance to unlock in-app perks (e.g. hearts, streak freezes).
 */
export function spendInternalLabasStorage(
  amount: number,
  perk: 'hearts' | 'streak_freeze'
): { success: boolean; progress: UserProgress; error?: string } {
  const current = getStoredProgress();
  const currentBalance =
    typeof current.internalLabasBalance === 'number'
      ? current.internalLabasBalance
      : calculateInternalLabas(current.xpBalance ?? current.xp ?? 0);

  if (currentBalance < amount) {
    return {
      success: false,
      progress: current,
      error: `Insufficient $LABAS balance. You need ${amount.toFixed(2)} $LABAS, but only have ${currentBalance.toFixed(2)} $LABAS.`,
    };
  }

  const updatedBalance = Number(Math.max(0, currentBalance - amount).toFixed(4));
  let updatedHearts = current.hearts;
  let updatedFreezes = current.streakFreezes ?? 1;

  if (perk === 'hearts') {
    updatedHearts = current.maxHearts || 5;
  } else if (perk === 'streak_freeze') {
    updatedFreezes = updatedFreezes + 1;
  }

  const updated: UserProgress = {
    ...current,
    internalLabasBalance: updatedBalance,
    hearts: updatedHearts,
    streakFreezes: updatedFreezes,
  };

  saveProgress(updated);
  return { success: true, progress: updated };
}

export function resetAllProgress(): UserProgress {
  const reset = { ...DEFAULT_PROGRESS };
  saveProgress(reset);
  return reset;
}
