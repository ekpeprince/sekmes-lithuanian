import {
  doc,
  setDoc,
  getDocs,
  getDocsFromCache,
  collection,
  query,
  orderBy,
  limit,
  serverTimestamp,
  Query,
  DocumentData,
  QuerySnapshot,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/lib/firebase';
import { LeagueTier, LEAGUE_TIERS, Competitor } from './league';

async function getDocsWithTimeout(
  q: Query<DocumentData>,
  timeoutMs = 5000
): Promise<QuerySnapshot<DocumentData> | null> {
  try {
    return await Promise.race([
      getDocs(q),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
  } catch {
    try {
      return await getDocsFromCache(q);
    } catch {
      return null;
    }
  }
}

const AVATAR_GRADIENTS = [
  'from-emerald-600 to-teal-700',
  'from-slate-600 to-slate-800',
  'from-amber-600 to-amber-700',
  'from-zinc-600 to-zinc-800',
  'from-teal-600 to-emerald-800',
];

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || 'L'
  );
}

function getAvatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

function normalizeLeagueTier(raw: unknown): LeagueTier {
  if (typeof raw === 'string' && raw in LEAGUE_TIERS) {
    return raw as LeagueTier;
  }
  return 'Geležis';
}

interface RawUserDoc {
  uid?: string;
  displayName?: string | null;
  photoURL?: string | null;
  city?: string | null;
  weeklyXp?: number;
  xp?: number;
  xpBalance?: number;
  streak?: number;
  streakDays?: number;
  league?: string;
  leagueTier?: string;
  progress?: {
    xp?: number;
    xpBalance?: number;
    streak?: number;
    streakDays?: number;
    leagueTier?: string;
  };
}

/**
 * Sync the logged-in user's public leaderboard fields to their `users/{userId}` document.
 */
export async function syncUserToLeaderboard(
  userId: string,
  profile: {
    displayName?: string | null;
    photoURL?: string | null;
    city?: string | null;
  },
  tier: LeagueTier,
  xp: number,
  streak: number
): Promise<void> {
  if (!db || !isFirebaseConfigured || !userId) return;

  try {
    const cleanName = (profile.displayName || '').trim() || 'Learner';
    const userRef = doc(db, 'users', userId);
    const updatePayload: Record<string, unknown> = {
      uid: userId,
      displayName: cleanName,
      photoURL: profile.photoURL || null,
      xp,
      xpBalance: xp,
      streak,
      streakDays: streak,
      league: tier,
      leagueTier: tier,
      updatedAt: serverTimestamp(),
    };

    if (profile.city && profile.city.trim()) {
      updatePayload.city = profile.city.trim();
    }

    await setDoc(userRef, updatePayload, { merge: true });
  } catch (err: unknown) {
    console.warn(
      'Notice: Could not sync user leaderboard profile to Firestore:',
      (err as Error)?.message || err
    );
  }
}

/**
 * Fetch strictly real users from the Firestore `users` collection,
 * ordered by `xpBalance` descending (limit 50), projecting only public fields.
 * Never returns mock or synthetic bot entries.
 */
export async function fetchRealLeaderboardMembers(
  filterTier?: LeagueTier
): Promise<Competitor[]> {
  if (!db || !isFirebaseConfigured) return [];

  try {
    const usersRef = collection(db, 'users');
    const orderedQuery = query(usersRef, orderBy('xpBalance', 'desc'), limit(50));
    let snapshot = await getDocsWithTimeout(orderedQuery, 5000);

    // Fallback if ordered query timed out, failed, or returned empty (e.g. legacy docs without top-level xpBalance)
    if (!snapshot || snapshot.empty) {
      const fallbackQuery = query(usersRef, limit(50));
      const fallbackSnap = await getDocsWithTimeout(fallbackQuery, 4000);
      if (fallbackSnap && !fallbackSnap.empty) {
        snapshot = fallbackSnap;
      }
    }

    if (!snapshot || snapshot.empty) return [];

    const parsed: Competitor[] = snapshot.docs.map((docSnap) => {
      const data = docSnap.data() as RawUserDoc;
      const uid = data.uid || docSnap.id;
      const displayName =
        typeof data.displayName === 'string' && data.displayName.trim()
          ? data.displayName.trim()
          : 'Learner';

      const rawXp =
        typeof data.weeklyXp === 'number'
          ? data.weeklyXp
          : typeof data.xp === 'number'
          ? data.xp
          : typeof data.xpBalance === 'number'
          ? data.xpBalance
          : typeof data.progress?.xp === 'number'
          ? data.progress.xp
          : 0;

      const rawStreak =
        typeof data.streak === 'number'
          ? data.streak
          : typeof data.streakDays === 'number'
          ? data.streakDays
          : typeof data.progress?.streak === 'number'
          ? data.progress.streak
          : 0;

      const city =
        typeof data.city === 'string' && data.city.trim().length > 0
          ? data.city.trim()
          : undefined;

      const league = normalizeLeagueTier(
        data.league || data.leagueTier || data.progress?.leagueTier
      );

      return {
        id: uid,
        uid,
        name: displayName,
        city,
        avatarColor: getAvatarGradient(uid),
        initials: getInitials(displayName),
        photoURL: typeof data.photoURL === 'string' && data.photoURL ? data.photoURL : undefined,
        streak: Math.max(0, Math.floor(rawStreak)),
        xp: Math.max(0, Math.floor(rawXp)),
        league,
        rank: 0,
      };
    });

    const filtered = filterTier
      ? parsed.filter((u) => u.league === filterTier)
      : parsed;

    filtered.sort((a, b) => b.xp - a.xp);

    return filtered.slice(0, 50).map((entry, idx) => ({
      ...entry,
      rank: idx + 1,
    }));
  } catch (err: unknown) {
    console.warn(
      'Notice: Could not fetch real Firestore leaderboard members:',
      (err as Error)?.message || err
    );
    return [];
  }
}
