import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { requireAdmin, writeAdminAuditLog } from '@/lib/adminAuth';

export const runtime = 'nodejs';

export interface FeatureFlags {
  aisteLiveEnabled: boolean;
  writingGradingEnabled: boolean;
  ttsEnabled: boolean;
  nativePushEnabled: boolean;
  maintenanceMode: boolean;
}

const DEFAULT_FLAGS: FeatureFlags = {
  aisteLiveEnabled: true,
  writingGradingEnabled: true,
  ttsEnabled: true,
  nativePushEnabled: true,
  maintenanceMode: false,
};

const ALLOWED_FLAG_KEYS = Object.keys(DEFAULT_FLAGS) as Array<keyof FeatureFlags>;

export async function GET(request: NextRequest) {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  const adminDb = getAdminFirestore();
  if (!adminDb) {
    return NextResponse.json(
      { error: 'Firebase Admin Firestore unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const snap = await adminDb.collection('app_config').doc('feature_flags').get();
    const data = snap.exists ? snap.data() || {} : {};

    const flags: FeatureFlags = {
      aisteLiveEnabled:
        typeof data.aisteLiveEnabled === 'boolean'
          ? data.aisteLiveEnabled
          : DEFAULT_FLAGS.aisteLiveEnabled,
      writingGradingEnabled:
        typeof data.writingGradingEnabled === 'boolean'
          ? data.writingGradingEnabled
          : DEFAULT_FLAGS.writingGradingEnabled,
      ttsEnabled:
        typeof data.ttsEnabled === 'boolean'
          ? data.ttsEnabled
          : DEFAULT_FLAGS.ttsEnabled,
      nativePushEnabled:
        typeof data.nativePushEnabled === 'boolean'
          ? data.nativePushEnabled
          : DEFAULT_FLAGS.nativePushEnabled,
      maintenanceMode:
        typeof data.maintenanceMode === 'boolean'
          ? data.maintenanceMode
          : DEFAULT_FLAGS.maintenanceMode,
    };

    return NextResponse.json(
      {
        admin: guard.admin,
        flags,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[ADMIN_FLAGS_GET_ERROR]:', (error as Error)?.message || error);
    return NextResponse.json(
      { error: 'Failed to load feature flags.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  const adminDb = getAdminFirestore();
  if (!adminDb) {
    return NextResponse.json(
      { error: 'Firebase Admin Firestore unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const body = await request.json();
    const incoming = body?.flags && typeof body.flags === 'object' ? body.flags : body;
    const updates: Partial<FeatureFlags> = {};

    for (const key of ALLOWED_FLAG_KEYS) {
      if (typeof incoming?.[key] === 'boolean') {
        updates[key] = incoming[key];
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: 'No valid boolean feature flags provided.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    await adminDb
      .collection('app_config')
      .doc('feature_flags')
      .set(
        {
          ...updates,
          updatedBy: guard.admin.email,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

    await writeAdminAuditLog({
      admin: guard.admin,
      action: 'FEATURE_FLAGS_UPDATED',
      details: updates,
    });

    return NextResponse.json(
      { ok: true, updated: updates },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[ADMIN_FLAGS_POST_ERROR]:', (error as Error)?.message || error);
    return NextResponse.json(
      { error: 'Failed to update feature flags.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
