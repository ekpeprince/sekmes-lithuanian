import { GoogleGenAI } from '@google/genai';
import { FieldValue, type Query, type DocumentData } from 'firebase-admin/firestore';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import {
  LITHUANIAN_RAG_CORPUS,
  type RagCefrLevel,
  type RagCategory,
  type RagKnowledgeChunk,
} from '@/data/lithuanian-rag-corpus';

export const RAG_EMBEDDING_MODEL = 'gemini-embedding-001';
export const RAG_EMBEDDING_DIMENSIONS = 768;
export const RAG_COLLECTION_NAME = 'curriculum_knowledge';

export interface RetrieveLithuanianContextParams {
  query: string;
  cefr?: RagCefrLevel;
  category?: RagCategory | string;
  topK?: number;
}

export interface RetrievedRagChunk {
  id: string;
  cefr: RagCefrLevel;
  moduleId: string;
  category: string;
  title: string;
  content: string;
}

export interface RetrieveLithuanianContextResult {
  chunks: RetrievedRagChunk[];
  formattedContext: string;
  source: 'firestore_vector' | 'curated_corpus_fallback';
}

function formatContextBlocks(chunks: RetrievedRagChunk[]): string {
  if (chunks.length === 0) return '';
  return chunks
    .map(
      (c, i) =>
        `[RULE ${i + 1} | ${c.cefr} | ${c.category} | ${c.moduleId}] ${c.title}\n${c.content}`
    )
    .join('\n\n---\n\n');
}

/**
 * Deterministic lexical fallback over the exact same verified `LITHUANIAN_RAG_CORPUS`
 * used only when Firestore Admin credentials are unavailable or the vector collection
 * has not yet been seeded, guaranteeing prompts remain 100% grounded in verified rules.
 */
function fallbackRetrieveFromCuratedCorpus(
  params: RetrieveLithuanianContextParams
): RetrievedRagChunk[] {
  const topK = params.topK || 4;
  const queryTokens = params.query
    .toLowerCase()
    .split(/[^a-zA-ZąčęėįšųūžĄČĘĖĮŠŲŪŽ0-9-]+/)
    .filter((t) => t.length >= 2);

  let pool: RagKnowledgeChunk[] = LITHUANIAN_RAG_CORPUS;
  if (params.cefr) {
    const exactCefr = pool.filter((c) => c.cefr === params.cefr);
    if (exactCefr.length > 0) pool = exactCefr;
  }
  if (params.category) {
    const exactCat = pool.filter((c) => c.category === params.category);
    if (exactCat.length > 0) pool = exactCat;
  }

  const scored = pool.map((chunk) => {
    const haystack = `${chunk.title} ${chunk.moduleId} ${chunk.category} ${chunk.content}`.toLowerCase();
    let score = 0;
    for (const tok of queryTokens) {
      if (haystack.includes(tok)) {
        score += tok.length >= 5 ? 3 : 1;
      }
    }
    return { chunk, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK).map((s) => s.chunk);
}

/**
 * Server-side Firestore Vector Search retriever:
 * 1. Embeds `query` with `gemini-embedding-001` (768d).
 * 2. Runs Firestore `findNearest("embedding", FieldValue.vector(queryVector), { limit: topK, distanceMeasure: "COSINE" })`
 *    with optional `cefr` and `category` pre-filters.
 * 3. Returns formatted ground-truth context blocks for Gemini prompt injection.
 */
export async function retrieveLithuanianContext(
  params: RetrieveLithuanianContextParams
): Promise<RetrieveLithuanianContextResult> {
  const topK = Math.max(1, Math.min(10, params.topK || 4));
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  const adminDb = getAdminFirestore();

  if (apiKey && adminDb) {
    let ragTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      const vectorLookup = (async (): Promise<RetrieveLithuanianContextResult | null> => {
        const ai = new GoogleGenAI({ apiKey });
        const embedRes = await ai.models.embedContent({
          model: RAG_EMBEDDING_MODEL,
          contents: params.query,
          config: {
            outputDimensionality: RAG_EMBEDDING_DIMENSIONS,
          },
        });

        const queryVector = embedRes.embeddings?.[0]?.values;
        if (queryVector && queryVector.length === RAG_EMBEDDING_DIMENSIONS) {
          let baseQuery: Query<DocumentData> = adminDb.collection(RAG_COLLECTION_NAME);
          if (params.cefr) {
            baseQuery = baseQuery.where('cefr', '==', params.cefr);
          }
          if (params.category) {
            baseQuery = baseQuery.where('category', '==', params.category);
          }

          const vectorQuery = baseQuery.findNearest(
            'embedding',
            FieldValue.vector(queryVector),
            {
              limit: topK,
              distanceMeasure: 'COSINE',
            }
          );

          const snap = await vectorQuery.get();
          if (!snap.empty) {
            const chunks: RetrievedRagChunk[] = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: (d.id as string) || docSnap.id,
                cefr: (d.cefr as RagCefrLevel) || 'A1',
                moduleId: (d.moduleId as string) || 'mod-01',
                category: (d.category as string) || 'grammar',
                title: (d.title as string) || docSnap.id,
                content: (d.content as string) || '',
              };
            });

            return {
              chunks,
              formattedContext: formatContextBlocks(chunks),
              source: 'firestore_vector',
            };
          }
        }
        return null;
      })();

      const timeoutPromise = new Promise<never>((_, reject) => {
        ragTimer = setTimeout(() => {
          reject(new Error('RAG vector retrieval timed out after 2500ms'));
        }, 2500);
      });

      const vectorResult = await Promise.race([vectorLookup, timeoutPromise]);
      if (vectorResult) {
        return vectorResult;
      }
    } catch (err) {
      console.warn(
        '[RAG_VECTOR_RETRIEVE_NOTICE] Falling back to curated corpus:',
        (err as Error)?.message || err
      );
    } finally {
      if (ragTimer !== undefined) {
        clearTimeout(ragTimer);
      }
    }
  }

  const fallbackChunks = fallbackRetrieveFromCuratedCorpus(params);
  return {
    chunks: fallbackChunks,
    formattedContext: formatContextBlocks(fallbackChunks),
    source: 'curated_corpus_fallback',
  };
}
