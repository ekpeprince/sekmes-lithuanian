import { initializeApp, getApps, cert, applicationDefault, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

let adminApp: App | null = null;
let adminDb: Firestore | null = null;
let initAttempted = false;

/**
 * Lazily initializes the Firebase Admin SDK on the server for Firestore Vector Search.
 * Supports:
 * 1. `FIREBASE_SERVICE_ACCOUNT_KEY` (JSON string or base64-encoded JSON)
 * 2. `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`
 * 3. `GOOGLE_APPLICATION_CREDENTIALS` / GCP Application Default Credentials
 */
export function getAdminFirestore(): Firestore | null {
  if (adminDb) return adminDb;
  if (initAttempted) return null;
  initAttempted = true;

  try {
    if (getApps().length > 0) {
      adminApp = getApps()[0];
    } else {
      const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
      const projectId =
        process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
      const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
      const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

      if (serviceAccountRaw) {
        const decoded = serviceAccountRaw.trim().startsWith('{')
          ? serviceAccountRaw
          : Buffer.from(serviceAccountRaw, 'base64').toString('utf8');
        const parsed = JSON.parse(decoded);
        adminApp = initializeApp({
          credential: cert(parsed),
          projectId: parsed.project_id || projectId,
        });
      } else if (projectId && clientEmail && privateKey) {
        adminApp = initializeApp({
          credential: cert({ projectId, clientEmail, privateKey }),
          projectId,
        });
      } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.K_SERVICE) {
        adminApp = initializeApp({
          credential: applicationDefault(),
          ...(projectId ? { projectId } : {}),
        });
      } else {
        return null;
      }
    }

    adminDb = getFirestore(adminApp);
    return adminDb;
  } catch (err) {
    console.warn('[FIREBASE_ADMIN_INIT_NOTICE]:', (err as Error)?.message || err);
    return null;
  }
}
