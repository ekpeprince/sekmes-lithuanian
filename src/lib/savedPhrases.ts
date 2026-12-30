// Saved phrases from Aistė AI Tutor — localStorage + Firestore cross-device sync
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/lib/firebase';

export interface SavedPhrase {
  id: string;
  lt: string;
  en: string;
  note?: string;
  savedAt: number;
}

const STORAGE_KEY = 'labasapp_saved_phrases_v1';
const MAX_SAVED_PHRASES = 100;

export function makePhraseId(lt: string): string {
  const normalized = lt.trim().toLowerCase().replace(/\s+/g, ' ');
  let hash = 5381;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = ((hash << 5) + hash) ^ normalized.charCodeAt(i);
  }
  return `phr_${(hash >>> 0).toString(36)}`;
}

export function getSavedPhrases(): SavedPhrase[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedPhrase =>
          Boolean(item && typeof item.id === 'string' && typeof item.lt === 'string')
      )
      .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  } catch {
    return [];
  }
}

function writeSavedPhrasesLocal(phrases: SavedPhrase[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(phrases.slice(0, MAX_SAVED_PHRASES))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function savePhrase(
  input: { lt: string; en?: string; note?: string },
  uid?: string | null
): SavedPhrase[] {
  const lt = input.lt.trim();
  if (!lt) return getSavedPhrases();

  const id = makePhraseId(lt);
  const phrase: SavedPhrase = {
    id,
    lt,
    en: (input.en || '').trim(),
    note: input.note?.trim() || 'Saved from Aistė',
    savedAt: Date.now(),
  };

  const existing = getSavedPhrases().filter((p) => p.id !== id);
  const updated = [phrase, ...existing].slice(0, MAX_SAVED_PHRASES);
  writeSavedPhrasesLocal(updated);

  if (uid && db && isFirebaseConfigured) {
    const ref = doc(db, 'users', uid, 'savedPhrases', id);
    void setDoc(ref, phrase, { merge: true }).catch((err) => {
      console.warn('[SAVED_PHRASES_CLOUD_SAVE_ERROR]:', err);
    });
  }

  return updated;
}

export function removeSavedPhrase(id: string, uid?: string | null): SavedPhrase[] {
  const updated = getSavedPhrases().filter((p) => p.id !== id);
  writeSavedPhrasesLocal(updated);

  if (uid && db && isFirebaseConfigured) {
    const ref = doc(db, 'users', uid, 'savedPhrases', id);
    void deleteDoc(ref).catch((err) => {
      console.warn('[SAVED_PHRASES_CLOUD_DELETE_ERROR]:', err);
    });
  }

  return updated;
}

export async function syncSavedPhrasesFromCloud(uid: string): Promise<SavedPhrase[]> {
  const local = getSavedPhrases();
  if (!uid || !db || !isFirebaseConfigured) return local;

  try {
    const q = query(
      collection(db, 'users', uid, 'savedPhrases'),
      orderBy('savedAt', 'desc'),
      limit(MAX_SAVED_PHRASES)
    );
    const snap = await getDocs(q);
    const mergedMap = new Map<string, SavedPhrase>();

    for (const item of local) {
      mergedMap.set(item.id, item);
    }

    snap.forEach((docSnap) => {
      const data = docSnap.data() as Partial<SavedPhrase>;
      if (!data.lt || typeof data.lt !== 'string') return;
      const id = typeof data.id === 'string' ? data.id : docSnap.id;
      const existing = mergedMap.get(id);
      const cloudSavedAt = typeof data.savedAt === 'number' ? data.savedAt : 0;
      if (!existing || cloudSavedAt >= (existing.savedAt || 0)) {
        mergedMap.set(id, {
          id,
          lt: data.lt,
          en: typeof data.en === 'string' ? data.en : existing?.en || '',
          note: typeof data.note === 'string' ? data.note : 'Saved from Aistė',
          savedAt: cloudSavedAt || existing?.savedAt || Date.now(),
        });
      }
    });

    const merged = Array.from(mergedMap.values())
      .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))
      .slice(0, MAX_SAVED_PHRASES);

    writeSavedPhrasesLocal(merged);
    return merged;
  } catch (err) {
    console.warn('[SAVED_PHRASES_CLOUD_SYNC_ERROR]:', err);
    return local;
  }
}
