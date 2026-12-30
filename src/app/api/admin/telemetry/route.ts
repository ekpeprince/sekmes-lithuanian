import { NextRequest, NextResponse } from 'next/server';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { requireAdmin } from '@/lib/adminAuth';

export const runtime = 'nodejs';

const ALLOWED_EVENT_TYPES = new Set([
  'ALL',
  'APP_OPEN',
  'PAGE_VIEW',
  'LESSON_START',
  'LESSON_COMPLETE',
  'LESSON_ABANDON',
  'EXERCISE_ANSWER',
  'TTS_CACHE_METRIC',
  'PRONUNCIATION_CLICK',
  'PRONUNCIATION_SUCCESS',
  'WHATSAPP_LEAD_CLICK',
]);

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

  const { searchParams } = new URL(request.url);
  const rawType = (searchParams.get('eventType') || 'ALL').trim();
  const eventTypeFilter = ALLOWED_EVENT_TYPES.has(rawType) ? rawType : 'ALL';

  try {
    const [eventsSnap, auditSnap] = await Promise.all([
      adminDb
        .collection('user_events')
        .orderBy('timestamp', 'desc')
        .limit(150)
        .get(),
      adminDb
        .collection('admin_audit_logs')
        .orderBy('createdAtMs', 'desc')
        .limit(50)
        .get()
        .catch(() => null),
    ]);

    const allEvents = eventsSnap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        eventType: typeof d.eventType === 'string' ? d.eventType : 'UNKNOWN',
        path: typeof d.path === 'string' ? d.path : '/',
        authUid: typeof d.authUid === 'string' ? d.authUid : null,
        clientTimestamp:
          typeof d.clientTimestamp === 'number' ? d.clientTimestamp : null,
        metadata:
          d.metadata && typeof d.metadata === 'object'
            ? (d.metadata as Record<string, unknown>)
            : {},
      };
    });

    // Aggregate quick KPI summaries across the latest 150 events
    let abandonCount = 0;
    let wrongAnswerCount = 0;
    let ttsCacheHits = 0;
    let ttsNetworkHits = 0;
    const weakTopics: Record<string, number> = {};

    for (const ev of allEvents) {
      if (ev.eventType === 'LESSON_ABANDON') {
        abandonCount += 1;
      } else if (ev.eventType === 'EXERCISE_ANSWER' && ev.metadata.isCorrect === false) {
        wrongAnswerCount += 1;
        const topic =
          typeof ev.metadata.grammarTopic === 'string' && ev.metadata.grammarTopic.trim()
            ? ev.metadata.grammarTopic.trim()
            : 'General';
        weakTopics[topic] = (weakTopics[topic] || 0) + 1;
      } else if (ev.eventType === 'TTS_CACHE_METRIC') {
        ttsCacheHits +=
          (Number(ev.metadata.memoryHits) || 0) +
          (Number(ev.metadata.cacheApiHits) || 0) +
          (Number(ev.metadata.dedupedHits) || 0);
        ttsNetworkHits += Number(ev.metadata.networkHits) || 0;
      }
    }

    const filteredEvents =
      eventTypeFilter === 'ALL'
        ? allEvents.slice(0, 100)
        : allEvents.filter((e) => e.eventType === eventTypeFilter).slice(0, 100);

    const topWeakTopics = Object.entries(weakTopics)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([topic, count]) => ({ topic, count }));

    const auditLogs = auditSnap
      ? auditSnap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            adminEmail: typeof d.adminEmail === 'string' ? d.adminEmail : 'admin',
            action: typeof d.action === 'string' ? d.action : 'UNKNOWN',
            targetUid: typeof d.targetUid === 'string' ? d.targetUid : null,
            details:
              d.details && typeof d.details === 'object'
                ? (d.details as Record<string, unknown>)
                : {},
            createdAtMs: typeof d.createdAtMs === 'number' ? d.createdAtMs : null,
          };
        })
      : [];

    return NextResponse.json(
      {
        summary: {
          sampleSize: allEvents.length,
          abandonCount,
          wrongAnswerCount,
          ttsCacheHits,
          ttsNetworkHits,
          topWeakTopics,
        },
        events: filteredEvents,
        auditLogs,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[ADMIN_TELEMETRY_GET_ERROR]:', (error as Error)?.message || error);
    return NextResponse.json(
      { error: 'Failed to load telemetry feed.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
