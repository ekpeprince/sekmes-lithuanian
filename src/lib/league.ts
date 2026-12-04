export type LeagueTier = 'Geležis' | 'Bronza' | 'Sidabras' | 'Auksas' | 'Gintaras' | 'Deimantas';

export { getLeagueTierByXp } from './storage';

export interface LeagueTierConfig {
  id: LeagueTier;
  name: string;
  englishName: string;
  icon: string;
  color: string;
  bgGradient: string;
  badgeBg: string;
  badgeText: string;
  minXp: number;
  description: string;
  englishDescription: string;
  rewards: {
    first: number; // Gems
    second: number;
    third: number;
  };
}

export interface Competitor {
  id: string;
  uid?: string;
  name: string;
  city?: string;
  flag?: string;
  avatarColor: string;
  initials: string;
  photoURL?: string;
  streak: number;
  xp: number;
  league?: LeagueTier;
  isUser?: boolean;
  isCurrentUser?: boolean;
  rank: number;
  change?: 'up' | 'down' | 'same';
}

export const LEAGUE_TIERS: Record<LeagueTier, LeagueTierConfig> = {
  Geležis: {
    id: 'Geležis',
    name: 'GELEŽINĖ LYGA',
    englishName: 'Iron League',
    icon: '⚔️',
    color: 'slate',
    bgGradient: 'from-slate-500 via-slate-600 to-slate-700',
    badgeBg: 'bg-slate-100',
    badgeText: 'text-slate-800',
    minXp: 0,
    description: 'Pradinė divizija visiems naujiems mokiniams. Užbaikite pirmąsias pamokas ir kilkite į Bronzą!',
    englishDescription: 'Starter division for all new learners. Complete your first lessons and climb to Bronze!',
    rewards: { first: 25, second: 15, third: 10 },
  },
  Bronza: {
    id: 'Bronza',
    name: 'BRONZINĖ LYGA',
    englishName: 'Bronze League',
    icon: '🥉',
    color: 'amber',
    bgGradient: 'from-amber-600 via-amber-700 to-amber-800',
    badgeBg: 'bg-amber-100',
    badgeText: 'text-amber-900',
    minXp: 150,
    description: 'Aktyvūs mokiniai, tvirtinantys lietuviškus pasisveikinimus, skaičius ir kavinės frazes.',
    englishDescription: 'Active learners practicing Lithuanian greetings, everyday numbers, and café phrases.',
    rewards: { first: 40, second: 25, third: 15 },
  },
  Sidabras: {
    id: 'Sidabras',
    name: 'SIDABRINĖ LYGA',
    englishName: 'Silver League',
    icon: '🥈',
    color: 'zinc',
    bgGradient: 'from-slate-400 via-zinc-500 to-slate-600',
    badgeBg: 'bg-slate-200',
    badgeText: 'text-slate-900',
    minXp: 400,
    description: 'Pažengusi divizija: veiksmažodžių asmenavimas, laiko klausimai ir linksnių galūnės.',
    englishDescription: 'Advanced division: verb conjugations, time questions, and noun case endings.',
    rewards: { first: 60, second: 35, third: 20 },
  },
  Auksas: {
    id: 'Auksas',
    name: 'AUKSINĖ LYGA',
    englishName: 'Gold League',
    icon: '🥇',
    color: 'yellow',
    bgGradient: 'from-amber-400 via-yellow-500 to-amber-600',
    badgeBg: 'bg-yellow-100',
    badgeText: 'text-yellow-950',
    minXp: 800,
    description: 'Atkakli kova dėl patekimo į prestižinę Gintarinę Lygą. Tik 3 geriausi gauna bilietą!',
    englishDescription: 'Competitive tier battling for qualification into the Amber League. Only the top 3 qualify!',
    rewards: { first: 80, second: 50, third: 30 },
  },
  Gintaras: {
    id: 'Gintaras',
    name: 'GINTARINĖ LYGA',
    englishName: 'Amber League',
    icon: '🔶',
    color: 'amber',
    bgGradient: 'from-amber-500 via-orange-500 to-amber-600',
    badgeBg: 'bg-amber-50',
    badgeText: 'text-amber-950',
    minXp: 1500,
    description: 'Prestižinė gintarinė divizija. Atkakli kova dėl patekimo į čempionų Deimantinę Lygą!',
    englishDescription: 'Prestigious Amber division. Fierce battle for qualification into the Diamond League!',
    rewards: { first: 100, second: 60, third: 40 },
  },
  Deimantas: {
    id: 'Deimantas',
    name: 'DEIMANTINĖ LYGA',
    englishName: 'Diamond League',
    icon: '💎',
    color: 'sky',
    bgGradient: 'from-cyan-500 via-sky-600 to-blue-700',
    badgeBg: 'bg-sky-50',
    badgeText: 'text-sky-950',
    minXp: 2500,
    description: 'Aukščiausia deimantinė divizija. Čia varžosi stipriausi kalbos meistrai ir čempionai!',
    englishDescription: 'The pinnacle Diamond division. Master linguists and champions battle here!',
    rewards: { first: 150, second: 90, third: 60 },
  },
};

/**
 * Calculates time remaining until Sunday 23:59:59 (Weekly Tournament Close)
 */
export function getLeagueTimeRemaining(): {
  days: number;
  hours: number;
  minutes: number;
  formatted: string;
  englishFormatted: string;
  weekNumber: number;
  isEndingSoon: boolean;
} {
  const now = new Date();

  // Calculate current ISO week number
  const startOfYear = new Date(now.getFullYear(), 0, 1);
  const daysSinceStart = Math.floor((now.getTime() - startOfYear.getTime()) / (24 * 60 * 60 * 1000));
  const weekNumber = Math.ceil((daysSinceStart + startOfYear.getDay() + 1) / 7);

  // Target: Sunday 23:59:59 of current week
  const currentDayOfWeek = now.getDay(); // 0 is Sunday, 1 is Monday ... 6 is Saturday
  const daysUntilSunday = currentDayOfWeek === 0 ? 0 : 7 - currentDayOfWeek;

  const targetSunday = new Date(now);
  targetSunday.setDate(now.getDate() + daysUntilSunday);
  targetSunday.setHours(23, 59, 59, 999);

  const diffMs = Math.max(0, targetSunday.getTime() - now.getTime());
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  const days = Math.floor(diffMinutes / (60 * 24));
  const hours = Math.floor((diffMinutes % (60 * 24)) / 60);
  const minutes = diffMinutes % 60;

  const formatted =
    days > 0
      ? `${days} d. ${hours} val.`
      : `${hours} val. ${minutes} min.`;

  const englishFormatted =
    days > 0
      ? `${days}d ${hours}h`
      : `${hours}h ${minutes}m`;

  return {
    days,
    hours,
    minutes,
    formatted,
    englishFormatted,
    weekNumber,
    isEndingSoon: days === 0 && hours < 8,
  };
}
