import {
  collection,
  doc,
  getDocs,
  getDocsFromCache,
  onSnapshot,
  setDoc,
  arrayUnion,
  increment,
  serverTimestamp,
  type QuerySnapshot,
  type DocumentData,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/lib/firebase';
import type { CefrLevel, ModuleProgressRecord, NodeType } from '@/data/curriculum-a1-a2';

function parseProgressSnapshot(
  snap: QuerySnapshot<DocumentData>
): Record<string, ModuleProgressRecord> {
  const result: Record<string, ModuleProgressRecord> = {};
  snap.forEach((docSnap) => {
    const data = docSnap.data();
    const moduleId = (data.moduleId as string) || docSnap.id;
    const bestScore = typeof data.bestScore === 'number' ? data.bestScore : 0;
    const checkpointPassed =
      typeof data.checkpointPassed === 'boolean'
        ? data.checkpointPassed
        : Boolean(data.passed);
    const checkpointBestScore =
      typeof data.checkpointBestScore === 'number'
        ? data.checkpointBestScore
        : checkpointPassed
        ? bestScore
        : 0;

    const rawNodeBestScores =
      data.nodeBestScores && typeof data.nodeBestScores === 'object'
        ? (data.nodeBestScores as Record<string, unknown>)
        : {};
    const nodeBestScores: Record<string, number> = {};
    for (const [k, v] of Object.entries(rawNodeBestScores)) {
      if (typeof v === 'number') nodeBestScores[k] = v;
    }

    const completedNodes = Array.isArray(data.completedNodes)
      ? data.completedNodes.filter((n): n is string => typeof n === 'string')
      : checkpointPassed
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
      nodeBestScores,
      checkpointPassed,
      checkpointBestScore,
      unlocked: typeof data.unlocked === 'boolean' ? data.unlocked : true,
      bestScore,
      lastScore: typeof data.lastScore === 'number' ? data.lastScore : 0,
      passed: checkpointPassed,
      attempts: typeof data.attempts === 'number' ? data.attempts : 1,
      updatedAt: typeof data.updatedAtIso === 'string' ? data.updatedAtIso : undefined,
    };
  });
  return result;
}

/**
 * Subscribe in real time to `users/{uid}/curriculumProgress` via Firestore `onSnapshot`
 * so the Learn tab winding tree stays immediately synced across completions and refreshes.
 */
export function subscribeCurriculumProgress(
  uid: string,
  onData: (records: Record<string, ModuleProgressRecord>) => void,
  onError?: (err: Error) => void
): () => void {
  if (!db || !isFirebaseConfigured || !uid) {
    onData({});
    return () => {};
  }

  const colRef = collection(db, 'users', uid, 'curriculumProgress');
  return onSnapshot(
    colRef,
    (snap) => {
      onData(parseProgressSnapshot(snap));
    },
    (err) => {
      console.error('[CURRICULUM_PROGRESS_SNAPSHOT_ERROR]:', err);
      onError?.(err);
    }
  );
}

/**
 * One-shot load of all NŠA A1–A2 module progress records from Firestore:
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
    return parseProgressSnapshot(finalSnap);
  } catch (err) {
    console.error('[CURRICULUM_PROGRESS_LOAD_ERROR]:', err);
    return {};
  }
}

/**
 * Persist a completed node to the single source of truth in Firestore:
 * `users/{uid}/curriculumProgress/{moduleId}`
 *
 * Uses `await setDoc(..., { merge: true })` with `arrayUnion(nodeId)` BEFORE resolving,
 * and NEVER swallows write errors.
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

  const prevBestScores = params.existing?.nodeBestScores ?? {};
  const bestForNode = Math.max(prevBestScores[params.nodeId] ?? 0, params.score);
  const nodeBestScores: Record<string, number> = {
    ...prevBestScores,
    [params.nodeId]: bestForNode,
  };

  const isCheckpoint = params.nodeType === 'checkpoint';
  const checkpointBestScore = isCheckpoint
    ? Math.max(params.existing?.checkpointBestScore ?? 0, params.score)
    : params.existing?.checkpointBestScore ?? 0;

  const checkpointPassed =
    Boolean(params.existing?.checkpointPassed || params.existing?.passed) ||
    checkpointBestScore >= params.unitPassThreshold;

  const bestScore = Math.max(params.existing?.bestScore ?? 0, params.score);
  const attempts = (params.existing?.attempts ?? 0) + 1;
  const updatedAt = new Date().toISOString();

  const record: ModuleProgressRecord = {
    moduleId: params.moduleId,
    cefr: params.cefr,
    completedNodes,
    nodeBestScores,
    checkpointPassed,
    checkpointBestScore,
    unlocked: true,
    bestScore,
    lastScore: params.score,
    passed: checkpointPassed,
    attempts,
    updatedAt,
  };

  if (!db || !isFirebaseConfigured) {
    throw new Error('Firebase Firestore is not configured.');
  }
  if (!params.uid) {
    throw new Error('Sign in to save your NŠA curriculum progress permanently.');
  }

  try {
    const progressRef = doc(db, 'users', params.uid, 'curriculumProgress', params.moduleId);
    const writePayload: Record<string, unknown> = {
      moduleId: record.moduleId,
      cefr: record.cefr,
      nodeBestScores,
      checkpointPassed: record.checkpointPassed,
      checkpointBestScore: record.checkpointBestScore,
      unlocked: true,
      bestScore: record.bestScore,
      lastScore: record.lastScore,
      passed: record.checkpointPassed,
      attempts: record.attempts,
      updatedAtIso: updatedAt,
      updatedAt: serverTimestamp(),
    };

    if (nodePassed) {
      writePayload.completedNodes = arrayUnion(params.nodeId);
    } else if (prevNodes.length > 0) {
      writePayload.completedNodes = prevNodes;
    } else {
      writePayload.completedNodes = [];
    }

    // MUST await setDoc before closing modal or returning to Learn tree
    await setDoc(progressRef, writePayload, { merge: true });

    // Increment real Firestore `xp`, `xpBalance`, and `weeklyXp` immediately for League sync
    if (params.xpAwarded > 0) {
      const userRef = doc(db, 'users', params.uid);
      await setDoc(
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
    console.error('[CURRICULUM_PROGRESS_WRITE_ERROR]: Failed to persist node progress:', err);
    throw err;
  }

  return record;
}
