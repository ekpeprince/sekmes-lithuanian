import { initializeApp, getApps, cert, applicationDefault, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';

let adminApp: App | null = null;
let adminDb: Firestore | null = null;
let adminAuth: Auth | null = null;
let adminMessaging: Messaging | null = null;
let initAttempted = false;

function ensureAdminApp(): App | null {
  if (adminApp) return adminApp;
  if (initAttempted) return null;
  initAttempted = true;

  try {
    if (getApps().length > 0) {
      adminApp = getApps()[0];
    } else {
      const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
      const projectId =
        process.env.FIREBASE_PROJECT_ID ||
        process.env.GOOGLE_CLOUD_PROJECT_ID ||
        process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
      const clientEmail =
        process.env.FIREBASE_CLIENT_EMAIL || process.env.GOOGLE_CLOUD_CLIENT_EMAIL;
      const privateKey = (
        process.env.FIREBASE_PRIVATE_KEY || process.env.GOOGLE_CLOUD_PRIVATE_KEY
      )?.replace(/\\n/g, '\n');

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
    return adminApp;
  } catch (err) {
    console.warn('[FIREBASE_ADMIN_INIT_NOTICE]:', (err as Error)?.message || err);
    return null;
  }
}

export function getAdminFirestore(): Firestore | null {
  if (adminDb) return adminDb;
  try {
    const app = ensureAdminApp();
    if (!app) return null;
    adminDb = getFirestore(app);
    return adminDb;
  } catch (err) {
    console.warn('[FIREBASE_ADMIN_FIRESTORE_NOTICE]:', (err as Error)?.message || err);
    return null;
  }
}

export function getAdminAuth(): Auth | null {
  if (adminAuth) return adminAuth;
  try {
    const app = ensureAdminApp();
    if (!app) return null;
    adminAuth = getAuth(app);
    return adminAuth;
  } catch (err) {
    console.warn('[FIREBASE_ADMIN_AUTH_NOTICE]:', (err as Error)?.message || err);
    return null;
  }
}

export function getAdminMessaging(): Messaging | null {
  if (adminMessaging) return adminMessaging;
  try {
    const app = ensureAdminApp();
    if (!app) return null;
    adminMessaging = getMessaging(app);
    return adminMessaging;
  } catch (err) {
    console.warn('[FIREBASE_ADMIN_MESSAGING_NOTICE]:', (err as Error)?.message || err);
    return null;
  }
}
