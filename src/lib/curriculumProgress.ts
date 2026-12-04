import {
  collection,
  doc,
  getDocs,
  getDocsFromCache,
  setDoc,
  increment,
  serverTimestamp,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/lib/firebase';
import type { CefrLevel, ModuleProgressRecord, NodeType } from '@/data/curriculum-a1-a2';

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
      const bestScore = typeof data.bestScore === 'number' ? data.bestScore : 0;
      const checkpointBestScore =
        typeof data.checkpointBestScore === 'number'
          ? data.checkpointBestScore
          : data.passed
          ? bestScore
          : 0;
      const completedNodes = Array.isArray(data.completedNodes)
        ? data.completedNodes.filter((n): n is string => typeof n === 'string')
        : data.passed
        ? [
            `${moduleId}-vocab`,
            `${moduleId}-grammar`,
            `${moduleId}-comprehension`,
            `${moduleId}-production`,
            `${moduleId}-checkpoint`,
          ]
        : [];

      result[moduleId] = {
        moduleId,
        cefr: (data.cefr as CefrLevel) || 'A1',
        completedNodes,
        checkpointBestScore,
        unlocked: typeof data.unlocked === 'boolean' ? data.unlocked : true,
        bestScore,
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
 * Persist a node attempt (vocab, grammar, comprehension, production, or checkpoint)
 * to `users/{uid}/curriculumProgress/{moduleId}` and immediately increment the user's
 * real Firestore `xp`, `xpBalance`, and `weeklyXp` fields for live League standings.
 */
export async function saveNodeProgress(params: {
  uid: string;
  moduleId: string;
  nodeId: string;
  nodeType: NodeType;
  cefr: CefrLevel;
  score: number;
  nodePassThreshold: number;
  unitPassThreshold: number;
  xpAwarded: number;
  existing?: ModuleProgressRecord;
}): Promise<ModuleProgressRecord> {
  const prevNodes = params.existing?.completedNodes ?? [];
  const nodePassed = params.score >= params.nodePassThreshold;
  const completedNodes =
    nodePassed && !prevNodes.includes(params.nodeId)
      ? [...prevNodes, params.nodeId]
      : prevNodes;

  const isCheckpoint = params.nodeType === 'checkpoint';
  const checkpointBestScore = isCheckpoint
    ? Math.max(params.existing?.checkpointBestScore ?? 0, params.score)
    : params.existing?.checkpointBestScore ?? 0;

  const bestScore = Math.max(params.existing?.bestScore ?? 0, params.score);
  const passed =
    Boolean(params.existing?.passed) ||
    checkpointBestScore >= params.unitPassThreshold;
  const attempts = (params.existing?.attempts ?? 0) + 1;
  const updatedAt = new Date().toISOString();

  const record: ModuleProgressRecord = {
    moduleId: params.moduleId,
    cefr: params.cefr,
    completedNodes,
    checkpointBestScore,
    unlocked: true,
    bestScore,
    lastScore: params.score,
    passed,
    attempts,
    updatedAt,
  };

  if (db && isFirebaseConfigured && params.uid) {
    try {
      const progressRef = doc(db, 'users', params.uid, 'curriculumProgress', params.moduleId);
      void setDoc(
        progressRef,
        {
          moduleId: record.moduleId,
          cefr: record.cefr,
          completedNodes: record.completedNodes,
          checkpointBestScore: record.checkpointBestScore,
          unlocked: record.unlocked,
          bestScore: record.bestScore,
          lastScore: record.lastScore,
          passed: record.passed,
          attempts: record.attempts,
          updatedAtIso: updatedAt,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      // Increment real Firestore `xp`, `xpBalance`, and `weeklyXp` immediately for League sync
      if (params.xpAwarded > 0) {
        const userRef = doc(db, 'users', params.uid);
        void setDoc(
          userRef,
          {
            uid: params.uid,
            xp: increment(params.xpAwarded),
            xpBalance: increment(params.xpAwarded),
            weeklyXp: increment(params.xpAwarded),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
    } catch (err) {
      console.warn('Notice: Could not persist node progress to Firestore:', err);
    }
  }

  return record;
}
