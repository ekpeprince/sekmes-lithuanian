// Persistent Long-Term Memory for AI Lithuanian Tutor (Aistė)
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/lib/firebase';

export interface TutorMemory {
  learnerName?: string;
  facts: string[];
  weakSpots: string[];
  recentTopics: string[];
  lastSessionDate?: string;
  totalSessions: number;
  tutorName: string;
}

export const DEFAULT_TUTOR_MEMORY: TutorMemory = {
  learnerName: undefined,
  facts: [],
  weakSpots: [],
  recentTopics: [],
  lastSessionDate: undefined,
  totalSessions: 0,
  tutorName: 'Aistė',
};

const STORAGE_KEY = 'sekmes_tutor_memory_v1';

export function getTutorMemory(): TutorMemory {
  if (typeof window === 'undefined') return DEFAULT_TUTOR_MEMORY;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_TUTOR_MEMORY;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_TUTOR_MEMORY, ...parsed, tutorName: 'Aistė' };
  } catch {
    return DEFAULT_TUTOR_MEMORY;
  }
}

export function saveTutorMemory(memory: TutorMemory): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
  } catch {}
}

export function recordNewSession(topic?: string): TutorMemory {
  const current = getTutorMemory();
  const updatedTopics = topic && !current.recentTopics.includes(topic)
    ? [topic, ...current.recentTopics.slice(0, 4)]
    : current.recentTopics;

  const updated: TutorMemory = {
    ...current,
    totalSessions: current.totalSessions + 1,
    lastSessionDate: new Date().toLocaleDateString('lt-LT', {
      month: 'long',
      day: 'numeric',
    }),
    recentTopics: updatedTopics,
  };

  saveTutorMemory(updated);
  return updated;
}

export function addLearnerFact(fact: string): TutorMemory {
  const current = getTutorMemory();
  const trimmed = fact.trim();
  if (!trimmed || current.facts.includes(trimmed)) return current;

  const updated: TutorMemory = {
    ...current,
    facts: [trimmed, ...current.facts.slice(0, 15)],
  };
  saveTutorMemory(updated);
  return updated;
}

export function setLearnerName(name: string): TutorMemory {
  const current = getTutorMemory();
  const updated: TutorMemory = {
    ...current,
    learnerName: name.trim(),
  };
  saveTutorMemory(updated);
  return updated;
}

export function addWeakSpot(spot: string): TutorMemory {
  const current = getTutorMemory();
  const trimmed = spot.trim();
  if (!trimmed || current.weakSpots.includes(trimmed)) return current;

  const updated: TutorMemory = {
    ...current,
    weakSpots: [trimmed, ...current.weakSpots.slice(0, 8)],
  };
  saveTutorMemory(updated);
  return updated;
}

export function clearTutorMemory(): TutorMemory {
  saveTutorMemory(DEFAULT_TUTOR_MEMORY);
  return DEFAULT_TUTOR_MEMORY;
}

export async function syncTutorMemoryToCloud(
  uid: string,
  memory: TutorMemory
): Promise<void> {
  if (!uid || !db || !isFirebaseConfigured) return;
  try {
    const ref = doc(db, 'users', uid, 'tutorMemory', 'profile');
    await setDoc(
      ref,
      {
        learnerName: memory.learnerName ?? null,
        facts: memory.facts.slice(0, 16),
        weakSpots: memory.weakSpots.slice(0, 10),
        recentTopics: memory.recentTopics.slice(0, 6),
        lastSessionDate: memory.lastSessionDate ?? null,
        totalSessions: memory.totalSessions,
        tutorName: 'Aistė',
        updatedAt: Date.now(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('[TUTOR_MEMORY_CLOUD_SAVE_ERROR]:', err);
  }
}

export async function syncTutorMemoryFromCloud(uid: string): Promise<TutorMemory> {
  const local = getTutorMemory();
  if (!uid || !db || !isFirebaseConfigured) return local;

  try {
    const ref = doc(db, 'users', uid, 'tutorMemory', 'profile');
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      if (local.facts.length > 0 || local.learnerName || local.totalSessions > 0) {
        void syncTutorMemoryToCloud(uid, local);
      }
      return local;
    }

    const cloud = snap.data() as Partial<TutorMemory>;
    const mergeUnique = (a: string[] = [], b: string[] = [], max = 16): string[] => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const item of [...a, ...b]) {
        const trimmed = typeof item === 'string' ? item.trim() : '';
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          out.push(trimmed);
          if (out.length >= max) break;
        }
      }
      return out;
    };

    const merged: TutorMemory = {
      learnerName: local.learnerName || (typeof cloud.learnerName === 'string' ? cloud.learnerName : undefined),
      facts: mergeUnique(local.facts, Array.isArray(cloud.facts) ? cloud.facts : [], 16),
      weakSpots: mergeUnique(local.weakSpots, Array.isArray(cloud.weakSpots) ? cloud.weakSpots : [], 10),
      recentTopics: mergeUnique(local.recentTopics, Array.isArray(cloud.recentTopics) ? cloud.recentTopics : [], 6),
      lastSessionDate: local.lastSessionDate || (typeof cloud.lastSessionDate === 'string' ? cloud.lastSessionDate : undefined),
      totalSessions: Math.max(
        local.totalSessions || 0,
        typeof cloud.totalSessions === 'number' ? cloud.totalSessions : 0
      ),
      tutorName: 'Aistė',
    };

    saveTutorMemory(merged);
    void syncTutorMemoryToCloud(uid, merged);
    return merged;
  } catch (err) {
    console.warn('[TUTOR_MEMORY_CLOUD_SYNC_ERROR]:', err);
    return local;
  }
}

// Generate formatted memory context string to send to the Gemini prompt
export function formatTutorMemoryPrompt(memory: TutorMemory): string {
  const parts: string[] = [];

  parts.push(`TUTOR IDENTITY: You are ${memory.tutorName}, a real, warm, supportive human Lithuanian language teacher living in Vilnius. You genuinely care about this student and remember past conversations.`);

  if (memory.learnerName) {
    parts.push(`STUDENT NAME: ${memory.learnerName}. Address them by their name when greeting or encouraging them.`);
  }

  if (memory.totalSessions > 1 && memory.lastSessionDate) {
    parts.push(`RELATIONSHIP HISTORY: This is session #${memory.totalSessions}. You last met on ${memory.lastSessionDate}.`);
  }

  if (memory.facts.length > 0) {
    parts.push(`WHAT YOU REMEMBER ABOUT THIS STUDENT (Personal facts):\n${memory.facts.map(f => `  • ${f}`).join('\n')}`);
  }

  if (memory.recentTopics.length > 0) {
    parts.push(`RECENT TOPICS DISCUSSED:\n${memory.recentTopics.map(t => `  • ${t}`).join('\n')}`);
  }

  if (memory.weakSpots.length > 0) {
    parts.push(`AREAS THEY ARE WORKING ON:\n${memory.weakSpots.map(w => `  • ${w}`).join('\n')}`);
  }

  parts.push(`INSTRUCTION ON MEMORY: Reference what you know naturally (e.g. "Džiugu tave vėl matyti!", mention their interests or past discussions if relevant). Do NOT recite memory like a robot; weave it in like a caring friend and mentor.`);

  return parts.join('\n\n');
}
