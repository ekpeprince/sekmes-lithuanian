import {
  collection,
  doc,
  getDocs,
  getDocsFromCache,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/lib/firebase';
import type { CefrLevel, ModuleProgressRecord } from '@/data/curriculum-a1-a2';

/**
 * Load all NŠA A1–A2 module progress records from Firestore:
 * `users/{uid}/curriculumProgress/{moduleId}`
 */
export async function loadCurriculumProgress(
  uid: string
): Promise<Record<string, ModuleProgressRecord>> {
  if (!db || !isFirebaseConfigured || !uid) return {};

  try {
    const colRef = collection(db, 'users', uid, 'curriculumProgress');
    const snap = await Promise.race([
      getDocs(colRef),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
    ]);

    const finalSnap = snap ?? (await getDocsFromCache(colRef).catch(() => null));
    if (!finalSnap || finalSnap.empty) return {};

    const result: Record<string, ModuleProgressRecord> = {};
    finalSnap.forEach((docSnap) => {
      const data = docSnap.data();
      const moduleId = (data.moduleId as string) || docSnap.id;
      result[moduleId] = {
        moduleId,
        cefr: (data.cefr as CefrLevel) || 'A1',
        bestScore: typeof data.bestScore === 'number' ? data.bestScore : 0,
        lastScore: typeof data.lastScore === 'number' ? data.lastScore : 0,
        passed: Boolean(data.passed),
        attempts: typeof data.attempts === 'number' ? data.attempts : 1,
        updatedAt: typeof data.updatedAtIso === 'string' ? data.updatedAtIso : undefined,
      };
    });

    return result;
  } catch (err) {
    console.warn('Notice: Could not load curriculumProgress from Firestore:', err);
    return {};
  }
}

/**
 * Persist a module checkpoint attempt to Firestore:
 * `users/{uid}/curriculumProgress/{moduleId}`
 */
export async function saveModuleProgress(params: {
  uid: string;
  moduleId: string;
  cefr: CefrLevel;
  score: number;
  passThreshold: number;
  existing?: ModuleProgressRecord;
}): Promise<ModuleProgressRecord> {
  const bestScore = Math.max(params.existing?.bestScore ?? 0, params.score);
  const passed = bestScore >= params.passThreshold;
  const attempts = (params.existing?.attempts ?? 0) + 1;
  const updatedAt = new Date().toISOString();

  const record: ModuleProgressRecord = {
    moduleId: params.moduleId,
    cefr: params.cefr,
    bestScore,
    lastScore: params.score,
    passed,
    attempts,
    updatedAt,
  };

  if (db && isFirebaseConfigured && params.uid) {
    try {
      const ref = doc(db, 'users', params.uid, 'curriculumProgress', params.moduleId);
      // Fire-and-forget safe write with merge so offline persistence never blocks UI
      void setDoc(
        ref,
        {
          moduleId: record.moduleId,
          cefr: record.cefr,
          bestScore: record.bestScore,
          lastScore: record.lastScore,
          passed: record.passed,
          attempts: record.attempts,
          updatedAtIso: updatedAt,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('Notice: Could not persist curriculumProgress to Firestore:', err);
    }
  }

  return record;
}
