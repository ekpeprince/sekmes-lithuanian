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

export interface TutorMessage {
  id: string;
  sender: 'user' | 'aiste' | 'leonas';
  text: string;
  translation?: string;
  suggestions?: string[];
  timestamp: string;
}

export interface TutorSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: TutorMessage[];
}

const STORAGE_KEY = 'labasapp_tutor_sessions';
const ACTIVE_SESSION_KEY = 'labasapp_active_tutor_session_id';

export const INITIAL_AISTE_GREETING =
  'Labas! Aš esu Aistė. Apie ką norėtum pasikalbėti šiandien?';
export const INITIAL_AISTE_TRANSLATION =
  "Hi! I'm Aistė. What would you like to talk about today?";

export function getTimestampNow(): number {
  return Date.now();
}

function getCurrentTimeStr(): string {
  if (typeof window === 'undefined') return '12:00';
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function migrateLegacyTutorMessage(m: TutorMessage): TutorMessage {
  const isLegacyAssistant = m.sender !== 'user';
  if (!isLegacyAssistant) return m;
  return {
    ...m,
    sender: 'aiste',
    text: typeof m.text === 'string'
      ? m.text.replace(/Aš esu Leonas\b/g, 'Aš esu Aistė').replace(/\bLeonas\b/g, 'Aistė')
      : m.text,
    translation: typeof m.translation === 'string'
      ? m.translation.replace(/I'm Leonas\b/g, "I'm Aistė").replace(/\bLeonas\b/g, 'Aistė')
      : m.translation,
  };
}

export function getSessions(): TutorSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const activeId = getActiveSessionId();
      const filtered = parsed
        .filter((s: TutorSession) => {
          const hasUserMsg = s.messages && s.messages.some((m) => m.sender === 'user');
          return hasUserMsg || s.id === activeId;
        })
        .map((s: TutorSession) => ({
          ...s,
          messages: Array.isArray(s.messages)
            ? s.messages.map(migrateLegacyTutorMessage)
            : [],
        }));
      return filtered.sort((a, b) => b.updatedAt - a.updatedAt);
    }
    return [];
  } catch (err) {
    console.warn('Failed to load tutor sessions from storage:', err);
    return [];
  }
}

export function saveSession(session: TutorSession): void {
  if (typeof window === 'undefined') return;
  try {
    const sessions = getSessions();
    const existingIndex = sessions.findIndex((s) => s.id === session.id);
    const updated = {
      ...session,
      updatedAt: Date.now(),
    };

    if (existingIndex >= 0) {
      sessions[existingIndex] = updated;
    } else {
      sessions.unshift(updated);
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch (err) {
    console.warn('Failed to save tutor session:', err);
  }
}

export function deleteSession(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    const sessions = getSessions().filter((s) => s.id !== id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));

    if (getActiveSessionId() === id) {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
    }
  } catch (err) {
    console.warn('Failed to delete tutor session:', err);
  }
}

export function getSession(id: string): TutorSession | null {
  const sessions = getSessions();
  return sessions.find((s) => s.id === id) || null;
}

export function getActiveSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(ACTIVE_SESSION_KEY);
}

export function setActiveSessionId(id: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(ACTIVE_SESSION_KEY, id);
}

export function createNewSession(initialTitle = 'New Conversation'): TutorSession {
  const now = Date.now();
  const newSession: TutorSession = {
    id: `session_${now}_${Math.random().toString(36).substring(2, 7)}`,
    title: initialTitle,
    createdAt: now,
    updatedAt: now,
    messages: [
      {
        id: `init-${now}`,
        sender: 'aiste',
        text: INITIAL_AISTE_GREETING,
        translation: INITIAL_AISTE_TRANSLATION,
        suggestions: [
          'Kaip sekasi?',
          'Papasakok apie Lietuvą 🇱🇹',
          'Išmokyk mane naują žodį',
        ],
        timestamp: getCurrentTimeStr(),
      },
    ],
  };

  saveSession(newSession);
  setActiveSessionId(newSession.id);
  return newSession;
}

const MAX_CLOUD_SESSIONS = 20;

export async function saveSessionToCloud(
  uid: string,
  session: TutorSession
): Promise<void> {
  if (!uid || !db || !isFirebaseConfigured) return;
  const hasUserMsg = session.messages.some((m) => m.sender === 'user');
  if (!hasUserMsg) return;

  try {
    const ref = doc(db, 'users', uid, 'tutorSessions', session.id);
    const cleanMessages = session.messages.slice(-60).map((m) => ({
      id: m.id,
      sender: m.sender,
      text: m.text,
      ...(m.translation ? { translation: m.translation } : {}),
      ...(m.suggestions && m.suggestions.length > 0 ? { suggestions: m.suggestions } : {}),
      timestamp: m.timestamp,
    }));

    await setDoc(
      ref,
      {
        id: session.id,
        title: session.title,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt || Date.now(),
        messages: cleanMessages,
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('[TUTOR_SESSION_CLOUD_SAVE_ERROR]:', err);
  }
}

export async function deleteSessionFromCloud(
  uid: string,
  sessionId: string
): Promise<void> {
  if (!uid || !db || !isFirebaseConfigured) return;
  try {
    const ref = doc(db, 'users', uid, 'tutorSessions', sessionId);
    await deleteDoc(ref);
  } catch (err) {
    console.warn('[TUTOR_SESSION_CLOUD_DELETE_ERROR]:', err);
  }
}

export async function syncTutorSessionsFromCloud(uid: string): Promise<TutorSession[]> {
  const local = getSessions();
  if (!uid || !db || !isFirebaseConfigured) return local;

  try {
    const q = query(
      collection(db, 'users', uid, 'tutorSessions'),
      orderBy('updatedAt', 'desc'),
      limit(MAX_CLOUD_SESSIONS)
    );
    const snap = await getDocs(q);
    const mergedMap = new Map<string, TutorSession>();

    for (const s of local) {
      mergedMap.set(s.id, s);
    }

    snap.forEach((docSnap) => {
      const data = docSnap.data() as Partial<TutorSession>;
      if (!Array.isArray(data.messages) || data.messages.length === 0) return;
      const id = typeof data.id === 'string' ? data.id : docSnap.id;
      const cloudSession: TutorSession = {
        id,
        title: typeof data.title === 'string' ? data.title : 'Conversation',
        createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
        updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
        messages: data.messages.map(migrateLegacyTutorMessage),
      };
      const existing = mergedMap.get(id);
      if (!existing || cloudSession.updatedAt > existing.updatedAt) {
        mergedMap.set(id, cloudSession);
      }
    });

    const merged = Array.from(mergedMap.values()).sort(
      (a, b) => b.updatedAt - a.updatedAt
    );

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      } catch {
        // Ignore storage quota errors
      }
    }

    return merged;
  } catch (err) {
    console.warn('[TUTOR_SESSION_CLOUD_SYNC_ERROR]:', err);
    return local;
  }
}
