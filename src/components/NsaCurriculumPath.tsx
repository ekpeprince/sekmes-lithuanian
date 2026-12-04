'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Lock,
  CheckCircle2,
  Play,
  GraduationCap,
  ShieldCheck,
  Clock,
  Zap,
  ChevronRight,
} from 'lucide-react';
import {
  NSA_CURRICULUM_MODULES,
  CefrLevel,
  NsaModule,
  ModuleProgressRecord,
  isNsaModuleUnlocked,
  getNsaModuleById,
} from '@/data/curriculum-a1-a2';
import {
  loadCurriculumProgress,
  saveModuleProgress,
} from '@/lib/curriculumProgress';
import { NsaModuleRunner } from '@/components/NsaModuleRunner';
import { useAuth } from '@/contexts/AuthContext';
import { useGame } from '@/context/GameContext';

export const NsaCurriculumPath: React.FC = () => {
  const { user } = useAuth();
  const { recordVoiceDrill } = useGame();
  const searchParams = useSearchParams();
  const requestedModuleId = searchParams.get('module');

  const [selectedCefr, setSelectedCefr] = useState<CefrLevel>('A1');
  const [progressMap, setProgressMap] = useState<Record<string, ModuleProgressRecord>>({});
  const [activeModule, setActiveModule] = useState<NsaModule | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  // Load Firestore curriculumProgress for the logged-in user
  useEffect(() => {
    let mounted = true;
    if (!user?.uid) {
      setProgressMap({});
      setIsLoaded(true);
      return;
    }

    loadCurriculumProgress(user.uid)
      .then((records) => {
        if (mounted) {
          setProgressMap(records);
        }
      })
      .finally(() => {
        if (mounted) setIsLoaded(true);
      });

    return () => {
      mounted = false;
    };
  }, [user?.uid]);

  // Support deep-link ?module=mod-XX from Aistė NŠA Exam Scorecard
  useEffect(() => {
    if (!requestedModuleId || !isLoaded) return;
    const mod = getNsaModuleById(requestedModuleId);
    if (!mod) return;
    setSelectedCefr(mod.cefr);
    setActiveModule(mod);
  }, [requestedModuleId, isLoaded]);

  const filteredModules = useMemo(
    () => NSA_CURRICULUM_MODULES.filter((m) => m.cefr === selectedCefr),
    [selectedCefr]
  );

  const a1PassedCount = useMemo(
    () =>
      NSA_CURRICULUM_MODULES.filter(
        (m) => m.cefr === 'A1' && progressMap[m.id]?.passed
      ).length,
    [progressMap]
  );

  const a2PassedCount = useMemo(
    () =>
      NSA_CURRICULUM_MODULES.filter(
        (m) => m.cefr === 'A2' && progressMap[m.id]?.passed
      ).length,
    [progressMap]
  );

  const handleModuleComplete = async (result: {
    moduleId: string;
    score: number;
    passed: boolean;
  }) => {
    const mod = getNsaModuleById(result.moduleId);
    if (!mod) return;

    const updated = await saveModuleProgress({
      uid: user?.uid || '',
      moduleId: mod.id,
      cefr: mod.cefr,
      score: result.score,
      passThreshold: mod.passThreshold,
      existing: progressMap[mod.id],
    });

    setProgressMap((prev) => ({ ...prev, [mod.id]: updated }));

    // Award XP via GameContext
    const xpAward = result.passed ? mod.xpReward : 10;
    recordVoiceDrill(xpAward, `nsa_${mod.id}`);
  };

  return (
    <section className="w-full mb-6" aria-label="NŠA A1–A2 Lithuanian Curriculum">
      {/* Header + Clean A1 / A2 Segmented Filter */}
      <div className="bg-white border border-slate-200/90 rounded-3xl p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/70 text-emerald-600 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight truncate">
                NŠA A1–A2 Curriculum Path
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Official 12-module standard Lithuanian progression
              </p>
            </div>
          </div>

          {/* A1 / A2 Segmented Control */}
          <div
            className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200/80 shrink-0 self-start sm:self-auto"
            role="tablist"
            aria-label="CEFR Level Filter"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCefr === 'A1'}
              onClick={() => setSelectedCefr('A1')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                selectedCefr === 'A1'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>A1 Bazinė</span>
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-md tabular-nums">
                {a1PassedCount}/6
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectedCefr === 'A2'}
              onClick={() => setSelectedCefr('A2')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                selectedCefr === 'A2'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>A2 I kat.</span>
              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-md tabular-nums">
                {a2PassedCount}/6
              </span>
            </button>
          </div>
        </div>

        {/* Module List */}
        <div className="space-y-2.5">
          {filteredModules.map((mod) => {
            const unlocked = isNsaModuleUnlocked(mod.id, progressMap);
            const record = progressMap[mod.id];
            const isPassed = Boolean(record?.passed);

            return (
              <button
                key={mod.id}
                type="button"
                disabled={!unlocked}
                onClick={() => setActiveModule(mod)}
                className={`w-full text-left rounded-2xl border p-3.5 sm:p-4 transition-all flex items-center justify-between gap-3 ${
                  !unlocked
                    ? 'bg-slate-50/80 border-slate-200/70 opacity-65 cursor-not-allowed'
                    : isPassed
                    ? 'bg-emerald-50/40 border-emerald-200/80 hover:border-emerald-400 cursor-pointer'
                    : mod.isCheckpoint
                    ? 'bg-amber-50/40 border-amber-200/90 hover:border-amber-400 cursor-pointer'
                    : 'bg-white border-slate-200/90 hover:border-emerald-400 cursor-pointer'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {/* Status Icon */}
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                      !unlocked
                        ? 'bg-slate-200/70 text-slate-500'
                        : isPassed
                        ? 'bg-emerald-600 text-white'
                        : mod.isCheckpoint
                        ? 'bg-amber-100 text-amber-700 border border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                    }`}
                  >
                    {!unlocked ? (
                      <Lock className="w-4 h-4" />
                    ) : isPassed ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : mod.isCheckpoint ? (
                      <ShieldCheck className="w-5 h-5" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" />
                    )}
                  </div>

                  {/* Module Details */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 tabular-nums">
                        Module {String(mod.order).padStart(2, '0')}
                      </span>
                      {mod.isCheckpoint && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                          {mod.passThreshold}% Checkpoint
                        </span>
                      )}
                      {record && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums ${
                            isPassed
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          Best: {record.bestScore}%
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 mt-0.5 leading-snug">
                      {mod.titleLt}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                      {mod.subtitle}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] font-medium text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {mod.estimatedMinutes} min
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold tabular-nums">
                        <Zap className="w-3 h-3 text-amber-500 fill-amber-500" />
                        +{mod.xpReward} XP
                      </span>
                      <span className="text-slate-300">•</span>
                      <span>Pass {mod.passThreshold}%</span>
                    </div>
                  </div>
                </div>

                {unlocked && (
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Module Runner Modal */}
      {activeModule && (
        <NsaModuleRunner
          module={activeModule}
          onClose={() => setActiveModule(null)}
          onComplete={handleModuleComplete}
        />
      )}
    </section>
  );
};
