/**
 * Ingestion script: Embeds every curated chunk in `src/data/lithuanian-rag-corpus.ts`
 * using Gemini `gemini-embedding-001` (768d) and writes it to Firestore collection
 * `curriculum_knowledge` using `FieldValue.vector(embedding)`.
 *
 * Usage:
 *   npx tsx scripts/seed-rag-knowledge.ts
 *
 * Required env vars:
 *   - GEMINI_API_KEY (or GOOGLE_API_KEY)
 *   - FIREBASE_SERVICE_ACCOUNT_KEY or GOOGLE_APPLICATION_CREDENTIALS
 */
import { GoogleGenAI } from '@google/genai';
import { FieldValue } from 'firebase-admin/firestore';
import { LITHUANIAN_RAG_CORPUS } from '../src/data/lithuanian-rag-corpus';
import { getAdminFirestore } from '../src/lib/firebaseAdmin';

const EMBEDDING_MODEL = 'gemini-embedding-001';
const EMBEDDING_DIMENSIONS = 768;
const COLLECTION_NAME = 'curriculum_knowledge';

async function main() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    throw new Error('Missing GEMINI_API_KEY or GOOGLE_API_KEY environment variable.');
  }

  const db = getAdminFirestore();
  if (!db) {
    throw new Error(
      'Firebase Admin Firestore is not configured. Set FIREBASE_SERVICE_ACCOUNT_KEY or GOOGLE_APPLICATION_CREDENTIALS.'
    );
  }

  const ai = new GoogleGenAI({ apiKey });
  const colRef = db.collection(COLLECTION_NAME);

  console.log(
    `Seeding ${LITHUANIAN_RAG_CORPUS.length} verified Lithuanian RAG chunks into "${COLLECTION_NAME}"...`
  );

  for (const chunk of LITHUANIAN_RAG_CORPUS) {
    const textToEmbed = `${chunk.title}\nCEFR: ${chunk.cefr} | Module: ${chunk.moduleId} | Category: ${chunk.category}\n${chunk.content}`;
    const response = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: textToEmbed,
      config: {
        outputDimensionality: EMBEDDING_DIMENSIONS,
      },
    });

    const values = response.embeddings?.[0]?.values;
    if (!values || values.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(
        `Unexpected embedding dimension for chunk "${chunk.id}": got ${values?.length ?? 0}, expected ${EMBEDDING_DIMENSIONS}.`
      );
    }

    await colRef.doc(chunk.id).set(
      {
        id: chunk.id,
        cefr: chunk.cefr,
        moduleId: chunk.moduleId,
        category: chunk.category,
        title: chunk.title,
        content: chunk.content,
        embedding: FieldValue.vector(values),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    console.log(`  ✓ Indexed ${chunk.id} (${chunk.cefr} / ${chunk.category})`);
  }

  console.log('Done! All Lithuanian curriculum_knowledge chunks seeded with 768d vectors.');
}

main().catch((err) => {
  console.error('RAG seeding failed:', err);
  process.exit(1);
});
