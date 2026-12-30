'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  addDoc,
  getDocs,
  deleteDoc,
  doc,
  query,
  orderBy,
} from 'firebase/firestore';
import {
  ShieldCheck,
  Users,
  Activity,
  Sliders,
  ClipboardList,
  FileText,
  Search,
  RefreshCw,
  LogOut,
  Ban,
  CheckCircle2,
  KeyRound,
  AlertTriangle,
  ExternalLink,
  X,
  Copy,
  Check,
  Bell,
  BellOff,
  Flame,
  Mail,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { auth, db } from '@/lib/firebase';
import { getLocalDateString } from '@/lib/storage';

type AdminTab = 'users' | 'telemetry' | 'flags' | 'audit' | 'blog';

interface AdminUserRow {
  uid: string;
  email: string | null;
  displayName: string;
  disabled: boolean;
  createdAt: string | null;
  lastSignInTime: string | null;
  xpBalance: number;
  streak: number;
  leagueTier: string;
  lastActiveDate: string | null;
  fcmTokenCount: number;
}

interface AdminUserDetail extends AdminUserRow {
  emailVerified: boolean;
  fcmTokenCount: number;
  completedLessonsCount: number;
  mistakesCount: number;
  curriculumProgress: Array<{
    moduleId: string;
    cefr: string | null;
    completedNodes: number;
    checkpointPassed: boolean;
    bestScore: number | null;
    attempts: number;
  }>;
  examAttempts: Array<{
    id: string;
    targetLevel: string | null;
    overallScore: number;
    passed: boolean;
    createdAtIso: string | null;
  }>;
}

interface TelemetryEventRow {
  id: string;
  eventType: string;
  path: string;
  authUid: string | null;
  clientTimestamp: number | null;
  metadata: Record<string, unknown>;
}

interface TelemetrySummary {
  sampleSize: number;
  abandonCount: number;
  wrongAnswerCount: number;
  ttsCacheHits: number;
  ttsNetworkHits: number;
  topWeakTopics: Array<{ topic: string; count: number }>;
}

interface AuditLogRow {
  id: string;
  adminEmail: string;
  action: string;
  targetUid: string | null;
  details: Record<string, unknown>;
  createdAtMs: number | null;
}

interface FeatureFlags {
  aisteLiveEnabled: boolean;
  writingGradingEnabled: boolean;
  ttsEnabled: boolean;
  nativePushEnabled: boolean;
  maintenanceMode: boolean;
}

interface BlogPostRecord {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  publishedAt: string;
}

const FLAG_META: Array<{ key: keyof FeatureFlags; label: string; description: string }> = [
  {
    key: 'aisteLiveEnabled',
    label: 'Aistė Live Voice Tutor',
    description: 'Enable real-time Gemini Live voice conversations and oral exam simulations.',
  },
  {
    key: 'writingGradingEnabled',
    label: 'AI Writing Grading',
    description: 'Enable server-side NŠA rubric grading on Rašymo praktika submissions.',
  },
  {
    key: 'ttsEnabled',
    label: 'Aistė TTS Audio',
    description: 'Enable /api/tts Lithuanian audio synthesis for lessons and listening drills.',
  },
  {
    key: 'nativePushEnabled',
    label: 'Native FCM Push Loop',
    description: 'Allow daily streak reminders, league overtake alerts, and battle push triggers.',
  },
  {
    key: 'maintenanceMode',
    label: 'Maintenance Mode',
    description: 'Flag the platform as undergoing scheduled maintenance.',
  },
];

export default function AdminPage() {
  const [user, setUser] = useState<User | null>(null);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(() => Boolean(auth));
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<AdminTab>('users');

  // Users tab state
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [streakRiskOnly, setStreakRiskOnly] = useState(false);
  const [noPushInactiveOnly, setNoPushInactiveOnly] = useState(false);
  const [loadingWinbackDryRun, setLoadingWinbackDryRun] = useState(false);
  const [winbackReportExpanded, setWinbackReportExpanded] = useState(true);
  const [winbackDryRunResult, setWinbackDryRunResult] = useState<{
    serverDateUtc: string | null;
    scanned: number;
    eligibleD3: number;
    eligibleD7: number;
    resendConfigured: boolean;
    skipped: {
      activeOrUnknown: number;
      hasPush: number;
      noEmail: number;
      disabled: number;
      optOut: number;
      alreadySent: number;
    };
    sampleCandidates: Array<{
      uid: string;
      displayName: string;
      email: string;
      lastActiveDate: string;
      inactiveDays: number;
      bucket: 'd3' | 'd7';
    }>;
  } | null>(null);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [selectedUser, setSelectedUser] = useState<AdminUserDetail | null>(null);
  const [loadingUserDetail, setLoadingUserDetail] = useState(false);
  const [actionBusyUid, setActionBusyUid] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [generatedResetLink, setGeneratedResetLink] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Telemetry & Audit tab state
  const [eventFilter, setEventFilter] = useState<string>('ALL');
  const [telemetrySummary, setTelemetrySummary] = useState<TelemetrySummary | null>(null);
  const [events, setEvents] = useState<TelemetryEventRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [loadingTelemetry, setLoadingTelemetry] = useState(false);

  // Feature flags state
  const [flags, setFlags] = useState<FeatureFlags>({
    aisteLiveEnabled: true,
    writingGradingEnabled: true,
    ttsEnabled: true,
    nativePushEnabled: true,
    maintenanceMode: false,
  });
  const [savingFlagKey, setSavingFlagKey] = useState<string | null>(null);

  // Blog CMS state (preserved)
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [content, setContent] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [publishingPost, setPublishingPost] = useState(false);
  const [posts, setPosts] = useState<BlogPostRecord[]>([]);
  const [fetchingPosts, setFetchingPosts] = useState(false);

  const getAuthHeaders = useCallback(async (targetUser?: User | null, forceRefresh = false) => {
    const active = targetUser || auth?.currentUser;
    if (!active) throw new Error('Not signed in');
    const token = await active.getIdToken(forceRefresh);
    return {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
  }, []);

  const loadFlags = useCallback(
    async (targetUser?: User | null): Promise<{ ok: boolean; error?: string }> => {
      try {
        const headers = await getAuthHeaders(targetUser, true);
        const res = await fetch('/api/admin/feature-flags', { headers });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          return {
            ok: false,
            error:
              (data && typeof data.error === 'string' && data.error) ||
              `HTTP ${res.status}: Server-side administrator authorization required.`,
          };
        }
        if (data?.flags) setFlags(data.flags);
        if (data?.admin?.email) setVerifiedEmail(data.admin.email);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while verifying administrator session.' };
      }
    },
    [getAuthHeaders]
  );

  const loadUsers = useCallback(
    async (q = '') => {
      setLoadingUsers(true);
      setError('');
      try {
        const headers = await getAuthHeaders();
        const url = q.trim()
          ? `/api/admin/users?q=${encodeURIComponent(q.trim())}`
          : '/api/admin/users';
        const res = await fetch(url, { headers });
        const data = await res.json();
        if (!res.ok) {
          setError(data?.error || 'Failed to load users.');
          return;
        }
        setUsers(Array.isArray(data.users) ? data.users : []);
      } catch {
        setError('Network error while loading users.');
      } finally {
        setLoadingUsers(false);
      }
    },
    [getAuthHeaders]
  );

  const loadUserDetail = useCallback(
    async (uid: string) => {
      setLoadingUserDetail(true);
      setGeneratedResetLink(null);
      setActionBanner(null);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`/api/admin/users?uid=${encodeURIComponent(uid)}`, { headers });
        const data = await res.json();
        if (res.ok && data?.user) {
          setSelectedUser(data.user);
        }
      } finally {
        setLoadingUserDetail(false);
      }
    },
    [getAuthHeaders]
  );

  const runWinbackDryRun = useCallback(async () => {
    setLoadingWinbackDryRun(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/cron/winback?dryRun=1', { headers });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Failed to run win-back dry-run preview.');
        return;
      }
      setWinbackDryRunResult({
        serverDateUtc: typeof data.serverDateUtc === 'string' ? data.serverDateUtc : null,
        scanned: Number(data.scanned) || 0,
        eligibleD3: Number(data.eligibleD3) || 0,
        eligibleD7: Number(data.eligibleD7) || 0,
        resendConfigured: Boolean(data.resendConfigured),
        skipped: {
          activeOrUnknown: Number(data.skipped?.activeOrUnknown) || 0,
          hasPush: Number(data.skipped?.hasPush) || 0,
          noEmail: Number(data.skipped?.noEmail) || 0,
          disabled: Number(data.skipped?.disabled) || 0,
          optOut: Number(data.skipped?.optOut) || 0,
          alreadySent: Number(data.skipped?.alreadySent) || 0,
        },
        sampleCandidates: Array.isArray(data.sampleCandidates)
          ? data.sampleCandidates.map((c: Record<string, unknown>) => ({
              uid: typeof c.uid === 'string' ? c.uid : '',
              displayName: typeof c.displayName === 'string' ? c.displayName : 'Learner',
              email: typeof c.email === 'string' ? c.email : '',
              lastActiveDate: typeof c.lastActiveDate === 'string' ? c.lastActiveDate : '—',
              inactiveDays: Number(c.inactiveDays) || 0,
              bucket: c.bucket === 'd7' ? 'd7' : 'd3',
            }))
          : [],
      });
      setWinbackReportExpanded(true);
    } catch {
      setError('Network error while running win-back dry-run preview.');
    } finally {
      setLoadingWinbackDryRun(false);
    }
  }, [getAuthHeaders]);

  const loadTelemetry = useCallback(
    async (filter = eventFilter) => {
      setLoadingTelemetry(true);
      setError('');
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(
          `/api/admin/telemetry?eventType=${encodeURIComponent(filter)}`,
          { headers }
        );
        const data = await res.json();
        if (!res.ok) {
          setError(data?.error || 'Failed to load telemetry.');
          return;
        }
        setTelemetrySummary(data.summary || null);
        setEvents(Array.isArray(data.events) ? data.events : []);
        setAuditLogs(Array.isArray(data.auditLogs) ? data.auditLogs : []);
      } catch {
        setError('Network error while loading telemetry.');
      } finally {
        setLoadingTelemetry(false);
      }
    },
    [eventFilter, getAuthHeaders]
  );

  const fetchExistingPosts = useCallback(async () => {
    if (!db) return;
    setFetchingPosts(true);
    try {
      const q = query(collection(db, 'blog_posts'), orderBy('publishedAt', 'desc'));
      const snapshot = await getDocs(q);
      setPosts(
        snapshot.docs.map((d) => ({
          id: d.id,
          title: d.data().title || 'Untitled',
          slug: d.data().slug || d.id,
          excerpt: d.data().excerpt || '',
          publishedAt: d.data().publishedAt || '',
        }))
      );
    } catch {
      // Ignore if blog_posts is empty or locked
    } finally {
      setFetchingPosts(false);
    }
  }, []);

  useEffect(() => {
    const currentAuth = auth;
    if (!currentAuth) {
      setAuthLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(currentAuth, async (currentUser) => {
      if (!currentUser) {
        setUser(null);
        setVerifiedEmail(null);
        setAuthLoading(false);
        return;
      }

      const result = await loadFlags(currentUser);
      if (result.ok) {
        setUser(currentUser);
        setError('');
        void loadUsers('');
        void loadTelemetry('ALL');
        void fetchExistingPosts();
      } else {
        await signOut(currentAuth).catch(() => {});
        setUser(null);
        setVerifiedEmail(null);
        setError(result.error || 'Access Denied: Server-side administrator authorization required.');
      }
      setAuthLoading(false);
    });

    return () => unsubscribe();
  }, [loadFlags, loadUsers, loadTelemetry, fetchExistingPosts]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!auth) {
      setError('Firebase Auth is not initialized.');
      return;
    }
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    }
  };

  const handleSignOut = async () => {
    if (auth) {
      await signOut(auth).catch(() => {});
    }
  };

  const handleUserAction = async (
    targetUid: string,
    action: 'disable' | 'enable' | 'reset_password'
  ) => {
    setActionBusyUid(targetUid);
    setActionBanner(null);
    setGeneratedResetLink(null);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers,
        body: JSON.stringify({ targetUid, action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Action failed.');
        return;
      }
      if (action === 'reset_password' && data.resetLink) {
        setGeneratedResetLink(data.resetLink);
        setActionBanner('Password reset link generated and recorded in the audit log.');
      } else {
        setActionBanner(
          action === 'disable'
            ? 'Account disabled and refresh tokens revoked.'
            : 'Account re-enabled.'
        );
        await loadUsers(userSearch);
        if (selectedUser?.uid === targetUid) {
          await loadUserDetail(targetUid);
        }
      }
      void loadTelemetry(eventFilter);
    } finally {
      setActionBusyUid(null);
    }
  };

  const handleToggleFlag = async (key: keyof FeatureFlags) => {
    const nextValue = !flags[key];
    setSavingFlagKey(key);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/feature-flags', {
        method: 'POST',
        headers,
        body: JSON.stringify({ flags: { [key]: nextValue } }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Failed to update feature flag.');
        return;
      }
      setFlags((prev) => ({ ...prev, [key]: nextValue }));
      void loadTelemetry(eventFilter);
    } finally {
      setSavingFlagKey(null);
    }
  };

  const slugify = (text: string) =>
    text
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '');

  const handleTitleChange = (newTitle: string) => {
    setTitle(newTitle);
    if (!slug || slug === slugify(title)) {
      setSlug(slugify(newTitle));
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !user) return;
    setPublishingPost(true);
    setSuccessMsg('');
    setError('');
    try {
      const cleanSlug = slugify(slug || title);
      await addDoc(collection(db, 'blog_posts'), {
        title: title.trim(),
        slug: cleanSlug,
        excerpt: excerpt.trim(),
        content: content.trim(),
        publishedAt: new Date().toISOString().split('T')[0],
      });
      setSuccessMsg(`Article published at /blog/${cleanSlug}`);
      setTitle('');
      setSlug('');
      setExcerpt('');
      setContent('');
      await fetchExistingPosts();
    } catch (err: unknown) {
      setError('Failed to publish: ' + (err instanceof Error ? err.message : 'Unknown error'));
    } finally {
      setPublishingPost(false);
    }
  };

  const handleDeletePost = async (postId: string, postTitle: string) => {
    if (!db || !user) return;
    if (!confirm(`Delete "${postTitle}"?`)) return;
    try {
      await deleteDoc(doc(db, 'blog_posts', postId));
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    } catch (err: unknown) {
      setError('Failed to delete post: ' + (err instanceof Error ? err.message : 'Unknown error'));
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center p-6 text-slate-600">
        <div className="text-sm font-medium animate-pulse">Verifying administrator session...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex flex-col items-center justify-center p-6 text-slate-900">
        <div className="w-full max-w-md mb-4 flex items-center justify-between">
          <Link href="/" className="text-xs font-semibold text-[#059669] hover:underline">
            Return to LabasApp
          </Link>
          <span className="text-xs font-medium text-slate-400">Server-Locked Admin</span>
        </div>
        <form
          onSubmit={handleLogin}
          className="bg-white border border-slate-200/80 p-8 rounded-2xl max-w-md w-full shadow-sm"
        >
          <div className="flex items-center gap-2.5 mb-2">
            <div className="h-9 w-9 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-[#059669]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">LabasApp Admin</h1>
          </div>
          <p className="text-xs text-slate-500 mb-6 leading-relaxed">
            Restricted console. Access is verified server-side via Firebase Admin SDK.
          </p>
          {error && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 p-3 rounded-xl text-xs mb-4 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Admin Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="admin@labasapp.com"
                className="w-full h-11 bg-white border border-slate-200 rounded-xl px-3.5 text-sm text-slate-900 focus:outline-none focus:border-[#059669]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="••••••••"
                className="w-full h-11 bg-white border border-slate-200 rounded-xl px-3.5 text-sm text-slate-900 focus:outline-none focus:border-[#059669]"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] bg-[#059669] hover:bg-[#047857] text-white font-semibold text-sm rounded-xl transition-colors duration-150 cursor-pointer"
            >
              Sign In
            </button>
          </div>
        </form>
      </div>
    );
  }

  const ttsTotal =
    (telemetrySummary?.ttsCacheHits || 0) + (telemetrySummary?.ttsNetworkHits || 0);
  const ttsHitRatePct =
    ttsTotal > 0 ? Math.round(((telemetrySummary?.ttsCacheHits || 0) / ttsTotal) * 100) : 0;

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 p-4 sm:p-8 w-full">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Bar */}
        <header className="bg-white border border-slate-200/80 rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-[#059669]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                LabasApp Operations Console
              </h1>
              <p className="text-xs text-slate-500">
                Verified Admin: {verifiedEmail || user.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors"
            >
              <span>App</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-slate-500" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {/* Tab Bar */}
        <nav className="flex flex-wrap gap-2" aria-label="Admin sections">
          {(
            [
              { id: 'users', label: 'Users & Progress', icon: Users },
              { id: 'telemetry', label: 'Telemetry & Drop-Offs', icon: Activity },
              { id: 'flags', label: 'Feature Switches', icon: Sliders },
              { id: 'audit', label: 'Audit Log', icon: ClipboardList },
              { id: 'blog', label: 'Blog CMS', icon: FileText },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200/80 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-medium text-rose-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {actionBanner && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-medium text-emerald-900 space-y-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
              <span>{actionBanner}</span>
            </div>
            {generatedResetLink && (
              <div className="flex items-center gap-2 bg-white border border-emerald-200 rounded-lg p-2">
                <code className="text-[11px] font-mono text-slate-700 truncate flex-1">
                  {generatedResetLink}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(generatedResetLink);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedLink ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 1: USERS & READ-ONLY PROGRESS */}
        {activeTab === 'users' && (() => {
          const todayStr = getLocalDateString();
          const refDateUtcStr =
            winbackDryRunResult?.serverDateUtc || new Date().toISOString().slice(0, 10);
          const parseYmdUtc = (ymd: string | null): number | null => {
            if (!ymd) return null;
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
            if (!m) return null;
            return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
          };
          const refUtcMs = parseYmdUtc(refDateUtcStr) ?? Date.now();
          const getInactiveDays = (lastActiveDate: string | null): number | null => {
            const ms = parseYmdUtc(lastActiveDate);
            if (ms === null) return null;
            return Math.floor((refUtcMs - ms) / (24 * 60 * 60 * 1000));
          };

          const isStreakAtRisk = (u: AdminUserRow) =>
            u.streak > 0 && u.lastActiveDate !== todayStr;
          const isNoPushInactive = (u: AdminUserRow) => {
            if (u.disabled) return false;
            if (!u.email || !u.email.includes('@')) return false;
            if ((u.fcmTokenCount || 0) > 0) return false;
            const days = getInactiveDays(u.lastActiveDate);
            return days !== null && days >= 3;
          };

          const streakRiskCount = users.filter(isStreakAtRisk).length;
          const noPushInactiveCount = users.filter(isNoPushInactive).length;
          const displayedUsers = users.filter((u) => {
            if (streakRiskOnly && !isStreakAtRisk(u)) return false;
            if (noPushInactiveOnly && !isNoPushInactive(u)) return false;
            return true;
          });

          return (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="lg:col-span-2 bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-100 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loadUsers(userSearch);
                    }}
                    className="flex-1 flex gap-2"
                  >
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        placeholder="Search by email, UID, or name..."
                        className="w-full h-11 pl-9 pr-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#059669]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      Search
                    </button>
                  </form>
                  <button
                    type="button"
                    onClick={() => void loadUsers(userSearch)}
                    className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStreakRiskOnly((prev) => !prev)}
                    aria-pressed={streakRiskOnly}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer tabular-nums ${
                      streakRiskOnly
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Flame className={`w-3.5 h-3.5 ${streakRiskOnly ? 'text-amber-600' : 'text-slate-400'}`} />
                    <span>Streak Risk ({streakRiskCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoPushInactiveOnly((prev) => !prev)}
                    aria-pressed={noPushInactiveOnly}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer tabular-nums ${
                      noPushInactiveOnly
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <BellOff className={`w-3.5 h-3.5 ${noPushInactiveOnly ? 'text-slate-200' : 'text-slate-400'}`} />
                    <span>No Push + Inactive 3d+ ({noPushInactiveCount})</span>
                  </button>
                  <button
                    type="button"
                    disabled={loadingWinbackDryRun}
                    onClick={() => void runWinbackDryRun()}
                    className="min-h-[38px] px-3 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-50 text-emerald-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Mail className="w-3.5 h-3.5 text-[#059669]" />
                    <span>{loadingWinbackDryRun ? 'Running Dry Run...' : 'Win-Back Dry Run'}</span>
                  </button>
                </div>

                {winbackDryRunResult && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700 overflow-hidden tabular-nums">
                    {/* Header Strip */}
                    <div className="px-3 py-2.5 flex items-center justify-between gap-2 bg-white border-b border-slate-200/70">
                      <button
                        type="button"
                        onClick={() => setWinbackReportExpanded((prev) => !prev)}
                        className="flex-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-left cursor-pointer min-w-0"
                        aria-expanded={winbackReportExpanded}
                      >
                        <span className="font-semibold text-slate-900">
                          Win-Back Dry Run Report (0 sent)
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {winbackDryRunResult.serverDateUtc ? `UTC ${winbackDryRunResult.serverDateUtc}` : 'UTC'} ·{' '}
                          {winbackDryRunResult.scanned} scanned
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          {winbackDryRunResult.eligibleD3} D3 · {winbackDryRunResult.eligibleD7} D7 eligible
                        </span>
                        {!winbackDryRunResult.resendConfigured && (
                          <span className="inline-flex text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                            RESEND_API_KEY not set
                          </span>
                        )}
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setWinbackReportExpanded((prev) => !prev)}
                          className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                          aria-label={winbackReportExpanded ? 'Collapse dry-run report' : 'Expand dry-run report'}
                        >
                          {winbackReportExpanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setWinbackDryRunResult(null)}
                          className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                          aria-label="Dismiss dry-run preview"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {winbackReportExpanded && (
                      <div className="p-3 space-y-3">
                        {/* Metrics & Skipped Breakdown */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 text-[11px]">
                          <div className="rounded-lg bg-white border border-slate-200/70 px-2.5 py-1.5">
                            <div className="text-slate-400">Active / &lt;3d</div>
                            <div className="font-bold text-slate-800">{winbackDryRunResult.skipped.activeOrUnknown}</div>
                          </div>
                          <div className="rounded-lg bg-white border border-slate-200/70 px-2.5 py-1.5">
                            <div className="text-slate-400">Has Push</div>
                            <div className="font-bold text-slate-800">{winbackDryRunResult.skipped.hasPush}</div>
                          </div>
                          <div className="rounded-lg bg-white border border-slate-200/70 px-2.5 py-1.5">
                            <div className="text-slate-400">No Email</div>
                            <div className="font-bold text-slate-800">{winbackDryRunResult.skipped.noEmail}</div>
                          </div>
                          <div className="rounded-lg bg-white border border-slate-200/70 px-2.5 py-1.5">
                            <div className="text-slate-400">Blocked</div>
                            <div className="font-bold text-slate-800">{winbackDryRunResult.skipped.disabled}</div>
                          </div>
                          <div className="rounded-lg bg-white border border-slate-200/70 px-2.5 py-1.5">
                            <div className="text-slate-400">Opted Out</div>
                            <div className="font-bold text-slate-800">{winbackDryRunResult.skipped.optOut}</div>
                          </div>
                          <div className="rounded-lg bg-white border border-slate-200/70 px-2.5 py-1.5">
                            <div className="text-slate-400">Already Sent</div>
                            <div className="font-bold text-slate-800">{winbackDryRunResult.skipped.alreadySent}</div>
                          </div>
                        </div>

                        {/* Sample Candidates Table */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-slate-700">
                              Sample Eligible Candidates ({winbackDryRunResult.sampleCandidates.length} shown of{' '}
                              {winbackDryRunResult.eligibleD3 + winbackDryRunResult.eligibleD7})
                            </span>
                          </div>
                          {winbackDryRunResult.sampleCandidates.length === 0 ? (
                            <div className="rounded-lg bg-white border border-slate-200/70 px-3 py-3 text-center text-[11px] text-slate-400">
                              No eligible candidates for Day-3 or Day-7 win-back right now.
                            </div>
                          ) : (
                            <div className="max-h-56 overflow-y-auto overflow-x-auto rounded-lg border border-slate-200/80 bg-white">
                              <table className="w-full text-left text-[11px]">
                                <thead className="sticky top-0 bg-slate-50 border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-500">
                                  <tr>
                                    <th className="px-2.5 py-2 font-semibold">Name</th>
                                    <th className="px-2.5 py-2 font-semibold">Email</th>
                                    <th className="px-2.5 py-2 font-semibold">Last Active</th>
                                    <th className="px-2.5 py-2 font-semibold">Inactive</th>
                                    <th className="px-2.5 py-2 font-semibold">Bucket</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {winbackDryRunResult.sampleCandidates.map((c) => (
                                    <tr
                                      key={c.uid}
                                      onClick={() => void loadUserDetail(c.uid)}
                                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                                    >
                                      <td className="px-2.5 py-1.5 font-medium text-slate-900 whitespace-nowrap">
                                        {c.displayName}
                                      </td>
                                      <td className="px-2.5 py-1.5 text-slate-600 whitespace-nowrap">
                                        {c.email}
                                      </td>
                                      <td className="px-2.5 py-1.5 text-slate-600 whitespace-nowrap">
                                        {c.lastActiveDate}
                                      </td>
                                      <td className="px-2.5 py-1.5 text-slate-700 font-medium whitespace-nowrap">
                                        {c.inactiveDays}d
                                      </td>
                                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                                        <span
                                          className={`inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                                            c.bucket === 'd7'
                                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          }`}
                                        >
                                          {c.bucket.toUpperCase()}
                                        </span>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">User</th>
                      <th className="px-4 py-3 font-semibold">XP / Streak</th>
                      <th className="px-4 py-3 font-semibold">Last Active</th>
                      <th className="px-4 py-3 font-semibold">FCM</th>
                      <th className="px-4 py-3 font-semibold">League</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {displayedUsers.map((u) => {
                      const atRisk = isStreakAtRisk(u);
                      const hasFcm = (u.fcmTokenCount || 0) > 0;
                      return (
                        <tr
                          key={u.uid}
                          onClick={() => void loadUserDetail(u.uid)}
                          className={`hover:bg-slate-50 cursor-pointer transition-colors ${
                            selectedUser?.uid === u.uid ? 'bg-emerald-50/40' : ''
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{u.displayName}</div>
                            <div className="text-[11px] text-slate-500">{u.email || u.uid}</div>
                          </td>
                          <td className="px-4 py-3 tabular-nums">
                            <span className="font-semibold text-slate-900">{u.xpBalance} XP</span>
                            <span className="text-slate-400"> · {u.streak}d</span>
                          </td>
                          <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="text-slate-700">{u.lastActiveDate || '—'}</span>
                              {atRisk && (
                                <span className="inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                  At risk
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                            {hasFcm ? (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"
                                title={`${u.fcmTokenCount} registered push device(s)`}
                              >
                                <Bell className="w-3 h-3" />
                                <span>{u.fcmTokenCount}</span>
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-50 text-slate-500 border border-slate-200"
                                title="No FCM push token registered"
                              >
                                <BellOff className="w-3 h-3" />
                                <span>Off</span>
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-700">{u.leagueTier}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                u.disabled
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {u.disabled ? 'Blocked' : 'Active'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {!loadingUsers && displayedUsers.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                          {streakRiskOnly || noPushInactiveOnly
                            ? 'No users match the active retention filters.'
                            : 'No users found.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Read-Only User Detail & Auth Controls */}
            <aside className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-slate-900">User Inspector</h2>
                {selectedUser && (
                  <button
                    type="button"
                    onClick={() => setSelectedUser(null)}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {loadingUserDetail ? (
                <p className="text-xs text-slate-400 py-6 text-center">Loading profile...</p>
              ) : !selectedUser ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  Select a user row to view read-only progress, curriculum modules, and auth controls.
                </p>
              ) : (
                <div className="space-y-4 text-xs">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{selectedUser.displayName}</div>
                    <div className="text-slate-500">{selectedUser.email || 'No email'}</div>
                    <div className="font-mono text-[10px] text-slate-400 mt-0.5 break-all">
                      {selectedUser.uid}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 tabular-nums">
                    <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
                      <div className="text-[10px] text-slate-500">XP Balance</div>
                      <div className="text-sm font-bold text-slate-900">{selectedUser.xpBalance}</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
                      <div className="text-[10px] text-slate-500">Streak / League</div>
                      <div className="text-sm font-bold text-slate-900">
                        {selectedUser.streak}d · {selectedUser.leagueTier}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
                      <div className="text-[10px] text-slate-500">Last Active</div>
                      <div className="font-semibold text-slate-800">
                        {selectedUser.lastActiveDate || '—'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
                      <div className="text-[10px] text-slate-500">FCM Devices</div>
                      <div className="font-semibold text-slate-800">
                        {selectedUser.fcmTokenCount}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1 text-[11px] text-slate-500">
                    <div>Created: {selectedUser.createdAt || '—'}</div>
                    <div>Last Sign-In: {selectedUser.lastSignInTime || '—'}</div>
                    <div>
                      Modules tracked: {selectedUser.curriculumProgress.length} · Exam attempts:{' '}
                      {selectedUser.examAttempts.length}
                    </div>
                  </div>

                  {selectedUser.curriculumProgress.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Curriculum Progress (Read-Only)
                      </div>
                      <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 border border-slate-200/80 rounded-xl">
                        {selectedUser.curriculumProgress.map((cp) => (
                          <div
                            key={cp.moduleId}
                            className="px-3 py-2 flex items-center justify-between tabular-nums"
                          >
                            <span className="font-mono text-[11px] text-slate-700">
                              {cp.moduleId}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {cp.completedNodes} nodes ·{' '}
                              {cp.bestScore !== null ? `${cp.bestScore}%` : '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Auth Reset / Block Controls */}
                  <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={actionBusyUid === selectedUser.uid}
                      onClick={() => void handleUserAction(selectedUser.uid, 'reset_password')}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <KeyRound className="w-4 h-4 text-slate-500" />
                      <span>Generate Password Reset Link</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyUid === selectedUser.uid}
                      onClick={() =>
                        void handleUserAction(
                          selectedUser.uid,
                          selectedUser.disabled ? 'enable' : 'disable'
                        )
                      }
                      className={`w-full min-h-[44px] px-3 rounded-xl font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                        selectedUser.disabled
                          ? 'bg-[#059669] hover:bg-[#047857] text-white'
                          : 'bg-rose-600 hover:bg-rose-700 text-white'
                      }`}
                    >
                      {selectedUser.disabled ? (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Unblock Account</span>
                        </>
                      ) : (
                        <>
                          <Ban className="w-4 h-4" />
                          <span>Block Account &amp; Revoke Sessions</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </aside>
          </div>
          );
        })()}

        {/* TAB 2: TELEMETRY & DROP-OFFS */}
        {activeTab === 'telemetry' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
              <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
                <div className="text-[11px] font-semibold text-slate-500">Recent Events</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  {telemetrySummary?.sampleSize ?? 0}
                </div>
              </div>
              <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
                <div className="text-[11px] font-semibold text-slate-500">Lesson Drop-Offs</div>
                <div className="text-2xl font-bold text-amber-700 mt-1">
                  {telemetrySummary?.abandonCount ?? 0}
                </div>
              </div>
              <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
                <div className="text-[11px] font-semibold text-slate-500">Wrong Answers</div>
                <div className="text-2xl font-bold text-rose-700 mt-1">
                  {telemetrySummary?.wrongAnswerCount ?? 0}
                </div>
              </div>
              <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
                <div className="text-[11px] font-semibold text-slate-500">TTS Cache Hit Rate</div>
                <div className="text-2xl font-bold text-[#059669] mt-1">{ttsHitRatePct}%</div>
              </div>
            </div>

            {telemetrySummary && telemetrySummary.topWeakTopics.length > 0 && (
              <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Top Weak Topics (Recent Sample)
                </h2>
                <div className="flex flex-wrap gap-2">
                  {telemetrySummary.topWeakTopics.map((wt) => (
                    <span
                      key={wt.topic}
                      className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs font-semibold text-slate-800 tabular-nums"
                    >
                      {wt.topic} ({wt.count})
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'ALL',
                    'LESSON_ABANDON',
                    'EXERCISE_ANSWER',
                    'TTS_CACHE_METRIC',
                    'LESSON_START',
                    'LESSON_COMPLETE',
                  ].map((ft) => (
                    <button
                      key={ft}
                      type="button"
                      onClick={() => {
                        setEventFilter(ft);
                        void loadTelemetry(ft);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        eventFilter === ft
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {ft}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void loadTelemetry(eventFilter)}
                  className="min-h-[36px] px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingTelemetry ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
                {events.map((ev) => (
                  <div key={ev.id} className="px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-block font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800 mr-2">
                        {ev.eventType}
                      </span>
                      <span className="text-slate-500 font-mono text-[11px]">{ev.path}</span>
                      <div className="text-[11px] text-slate-500 font-mono mt-1 truncate">
                        {JSON.stringify(ev.metadata)}
                      </div>
                    </div>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {ev.clientTimestamp
                        ? new Date(ev.clientTimestamp).toLocaleString()
                        : '—'}
                    </span>
                  </div>
                ))}
                {!loadingTelemetry && events.length === 0 && (
                  <p className="px-4 py-8 text-center text-xs text-slate-400">
                    No matching events yet.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: FEATURE SWITCHES */}
        {activeTab === 'flags' && (
          <section className="bg-white border border-slate-200/80 rounded-2xl divide-y divide-slate-100">
            {FLAG_META.map((item) => {
              const enabled = flags[item.key];
              const busy = savingFlagKey === item.key;
              return (
                <div
                  key={item.key}
                  className="p-5 flex items-center justify-between gap-4"
                >
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{item.label}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">{item.description}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleFlag(item.key)}
                    className={`min-h-[44px] min-w-[92px] px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                      enabled
                        ? 'bg-[#059669] hover:bg-[#047857] text-white'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {busy ? 'Saving...' : enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              );
            })}
          </section>
        )}

        {/* TAB 4: AUDIT LOG */}
        {activeTab === 'audit' && (
          <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Admin Audit Log</h2>
              <button
                type="button"
                onClick={() => void loadTelemetry(eventFilter)}
                className="min-h-[36px] px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingTelemetry ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-mono font-bold text-slate-900">{log.action}</span>
                    <span className="text-slate-500"> by {log.adminEmail}</span>
                    {log.targetUid && (
                      <span className="text-slate-400 font-mono"> → {log.targetUid}</span>
                    )}
                    {Object.keys(log.details || {}).length > 0 && (
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {JSON.stringify(log.details)}
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                    {log.createdAtMs ? new Date(log.createdAtMs).toLocaleString() : '—'}
                  </span>
                </div>
              ))}
              {auditLogs.length === 0 && (
                <p className="px-4 py-8 text-center text-xs text-slate-400">
                  No admin actions recorded yet.
                </p>
              )}
            </div>
          </section>
        )}

        {/* TAB 5: BLOG CMS (PRESERVED) */}
        {activeTab === 'blog' && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200/80 p-6 rounded-2xl">
              <div className="flex justify-between items-center mb-6 border-b border-slate-100 pb-4">
                <h2 className="text-base font-bold text-slate-900">Publish SEO Article</h2>
                <Link
                  href="/blog"
                  target="_blank"
                  className="text-xs font-semibold text-[#059669] hover:underline"
                >
                  View Live Blog
                </Link>
              </div>
              {successMsg && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 p-3 rounded-xl text-xs mb-4">
                  {successMsg}
                </div>
              )}
              <form onSubmit={handlePublish} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Article Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    required
                    className="w-full h-11 bg-white border border-slate-200 rounded-xl px-3.5 text-sm text-slate-900 focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    URL Slug
                  </label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    required
                    className="w-full h-11 bg-white border border-slate-200 rounded-xl px-3.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SEO Meta Excerpt
                  </label>
                  <textarea
                    value={excerpt}
                    onChange={(e) => setExcerpt(e.target.value)}
                    rows={2}
                    required
                    className="w-full bg-white border border-slate-200 rounded-xl p-3 text-sm text-slate-900 focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Content (HTML)
                  </label>
                  <textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    rows={8}
                    required
                    className="w-full bg-white border border-slate-200 rounded-xl p-3 text-sm font-mono text-slate-900 focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={publishingPost}
                  className="w-full min-h-[44px] bg-[#059669] hover:bg-[#047857] text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                >
                  {publishingPost ? 'Publishing...' : 'Publish Article'}
                </button>
              </form>
            </div>

            <div className="bg-white border border-slate-200/80 p-6 rounded-2xl">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-bold text-slate-900">
                  Published Articles ({posts.length})
                </h2>
                <button
                  type="button"
                  onClick={() => void fetchExistingPosts()}
                  className="text-xs font-semibold text-slate-500 hover:text-[#059669] cursor-pointer"
                >
                  {fetchingPosts ? 'Refreshing...' : 'Refresh'}
                </button>
              </div>
              {posts.length === 0 ? (
                <p className="text-xs text-slate-400">No articles published yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {posts.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{p.title}</p>
                        <p className="text-slate-400 font-mono truncate">
                          /blog/{p.slug} · {p.publishedAt}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <Link
                          href={`/blog/${p.slug}`}
                          target="_blank"
                          className="font-semibold text-[#059669] hover:underline"
                        >
                          View
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleDeletePost(p.id, p.title)}
                          className="font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
