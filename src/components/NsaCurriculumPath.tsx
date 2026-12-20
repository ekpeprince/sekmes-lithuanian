'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  BookOpen,
  Layers,
  Headphones,
  PenLine,
  Crown,
  Check,
  Lock,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import {
  LABASAPP_CURRICULUM,
  CefrLevel,
  NsaModule,
  CurriculumNode,
  NodeType,
  ModuleProgressRecord,
  isNsaModuleUnlocked,
  isNodeUnlocked,
  getNsaModuleById,
} from '@/data/curriculum-a1-a2';
import {
  subscribeCurriculumProgress,
  saveNodeProgress,
} from '@/lib/curriculumProgress';
import { NsaModuleRunner } from '@/components/NsaModuleRunner';
import { useAuth } from '@/contexts/AuthContext';
import { useGame } from '@/context/GameContext';
import { sounds } from '@/lib/audio';

const NODE_ICONS: Record<NodeType, React.ComponentType<{ className?: string }>> = {
  vocab: BookOpen,
  grammar: Layers,
  comprehension: Headphones,
  production: PenLine,
  checkpoint: Crown,
};

// Gentle S-curve horizontal offsets (in px) for the 5 nodes in each Unit
// Sized conservatively so 360px–430px mobile viewports never overflow
const WINDING_OFFSETS = [0, -48, -24, 48, 0];

export const NsaCurriculumPath: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const { recordVoiceDrill } = useGame();
  const searchParams = useSearchParams();
  const requestedModuleId = searchParams.get('module');

  const [selectedCefr, setSelectedCefr] = useState<CefrLevel>('A1');
  const [progressMap, setProgressMap] = useState<Record<string, ModuleProgressRecord>>({});
  const [activeSession, setActiveSession] = useState<{
    module: NsaModule;
    node: CurriculumNode;
  } | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [syncToastError, setSyncToastError] = useState<string | null>(null);

  // Wait for Firebase Auth to finish loading, then attach a real-time Firestore `onSnapshot` listener
  useEffect(() => {
    if (authLoading) return;

    if (!user?.uid) {
      setProgressMap({});
      setIsLoaded(true);
      return;
    }

    const unsubscribe = subscribeCurriculumProgress(
      user.uid,
      (records) => {
        setProgressMap(records);
        setIsLoaded(true);
        setSyncToastError(null);
      },
      (err) => {
        console.error('[LEARN_TAB_SNAPSHOT_ERROR]:', err);
        setIsLoaded(true);
        setSyncToastError('Could not sync curriculum progress from Firestore.');
      }
    );

    return () => {
      unsubscribe();
    };
  }, [authLoading, user?.uid]);

  // Deep-link support (?module=mod-XX from Aistė NŠA Exam Scorecard)
  useEffect(() => {
    if (!requestedModuleId || !isLoaded) return;
    const mod = getNsaModuleById(requestedModuleId);
    if (!mod) return;
    setSelectedCefr(mod.cefr);
    const completed = progressMap[mod.id]?.completedNodes || [];
    const nextNode =
      mod.nodes.find((n) => !completed.includes(n.id)) || mod.nodes[0];
    setActiveSession({ module: mod, node: nextNode });
  }, [requestedModuleId, isLoaded, progressMap]);

  const filteredUnits = useMemo(
    () => LABASAPP_CURRICULUM.filter((m) => m.cefr === selectedCefr),
    [selectedCefr]
  );

  const a1NodesDone = useMemo(
    () =>
      LABASAPP_CURRICULUM.filter((m) => m.cefr === 'A1').reduce(
        (acc, m) => acc + (progressMap[m.id]?.completedNodes?.length ?? 0),
        0
      ),
    [progressMap]
  );

  const a2NodesDone = useMemo(
    () =>
      LABASAPP_CURRICULUM.filter((m) => m.cefr === 'A2').reduce(
        (acc, m) => acc + (progressMap[m.id]?.completedNodes?.length ?? 0),
        0
      ),
    [progressMap]
  );

  // Identify the single current active node across the filtered phase
  const activeNodeId = useMemo(() => {
    for (const unit of filteredUnits) {
      if (!isNsaModuleUnlocked(unit.id, progressMap)) continue;
      const completed = progressMap[unit.id]?.completedNodes || [];
      for (let i = 0; i < unit.nodes.length; i++) {
        const node = unit.nodes[i];
        if (!completed.includes(node.id) && isNodeUnlocked(unit, i, progressMap)) {
          return node.id;
        }
      }
    }
    return null;
  }, [filteredUnits, progressMap]);

  const handleNodeComplete = async (result: {
    moduleId: string;
    nodeId: string;
    nodeType: NodeType;
    score: number;
    passed: boolean;
    xpAwarded: number;
    comboBonusXp: number;
  }) => {
    const mod = getNsaModuleById(result.moduleId);
    const node = mod?.nodes.find((n) => n.id === result.nodeId);
    if (!mod || !node) return;

    setSyncToastError(null);

    // For guests, record local XP without blocking the post-lesson summary screen
    // (the summary screen displays an actionable Sign In card to save permanently).
    if (!user?.uid) {
      recordVoiceDrill(result.xpAwarded, `nsa_${node.id}`);
      return;
    }

    try {
      const updated = await saveNodeProgress({
        uid: user.uid,
        moduleId: mod.id,
        nodeId: node.id,
        nodeType: node.nodeType,
        cefr: mod.cefr,
        score: result.score,
        nodePassThreshold: node.passThreshold,
        unitPassThreshold: mod.passThreshold,
        xpAwarded: result.xpAwarded,
        existing: progressMap[mod.id],
      });

      setProgressMap((prev) => ({ ...prev, [mod.id]: updated }));
      recordVoiceDrill(result.xpAwarded, `nsa_${node.id}`);
    } catch (err) {
      const msg =
        (err as Error)?.message ||
        'Could not save your node progress to Firestore.';
      console.error('[HANDLE_NODE_COMPLETE_ERROR]:', err);
      setSyncToastError(msg);
      throw err;
    }
  };

  return (
    <div className="w-full space-y-6">
      {syncToastError && (
        <div
          role="alert"
          className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs font-semibold text-amber-950 flex items-center justify-between gap-2 shadow-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="truncate">{syncToastError}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncToastError(null)}
            className="text-amber-700 hover:text-amber-950 font-bold shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      {/* Unified Top Segmented Switcher: A1 Bazinė (Units 1–6) | A2 I kat. (Units 7–12) */}
      <div className="sticky top-2 md:top-20 z-20 flex justify-center">
        <div
          className="inline-flex w-full max-w-md p-1 rounded-2xl bg-slate-100/95 backdrop-blur-md border border-slate-200/90 shadow-xs"
          role="tablist"
          aria-label="NŠA Curriculum Phase"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCefr === 'A1'}
            onClick={() => {
              sounds.playClick();
              setSelectedCefr('A1');
            }}
            className={`flex-1 px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 min-w-0 ${
              selectedCefr === 'A1'
                ? 'bg-[#059669] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="truncate">A1 Bazinė (Units 1–6)</span>
            <span
              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums shrink-0 ${
                selectedCefr === 'A1'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200/80 text-slate-600'
              }`}
            >
              {a1NodesDone}/30
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={selectedCefr === 'A2'}
            onClick={() => {
              sounds.playClick();
              setSelectedCefr('A2');
            }}
            className={`flex-1 px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 min-w-0 ${
              selectedCefr === 'A2'
                ? 'bg-[#0F172A] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="truncate">A2 I kat. (Units 7–12)</span>
            <span
              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums shrink-0 ${
                selectedCefr === 'A2'
                  ? 'bg-[#D97706] text-white'
                  : 'bg-slate-200/80 text-slate-600'
              }`}
            >
              {a2NodesDone}/30
            </span>
          </button>
        </div>
      </div>

      {/* Unified 12-Unit Winding Tree */}
      <div className="space-y-8">
        {filteredUnits.map((unit) => {
          const unitUnlocked = isNsaModuleUnlocked(unit.id, progressMap);
          const unitProgress = progressMap[unit.id];
          const completedNodes = unitProgress?.completedNodes || [];
          const isA2 = unit.cefr === 'A2';

          return (
            <section
              key={unit.id}
              aria-label={`Unit ${unit.order}: ${unit.titleLt}`}
              className="w-full"
            >
              {/* Unit Banner — Strict Brand Palette */}
              <div
                className={`rounded-3xl p-4 sm:p-5 shadow-sm border transition-opacity ${
                  isA2
                    ? 'bg-[#0F172A] border-slate-800 text-white'
                    : 'bg-[#059669] border-emerald-700/60 text-white'
                } ${!unitUnlocked ? 'opacity-70' : ''}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                          isA2
                            ? 'bg-[#D97706] text-white'
                            : 'bg-white/20 text-white'
                        }`}
                      >
                        Unit {unit.order} • {unit.cefr}
                      </span>
                      {unit.isCheckpoint && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-200 border border-amber-400/30">
                          <ShieldCheck className="w-3 h-3" />
                          <span>{unit.passThreshold}% Gate</span>
                        </span>
                      )}
                      {!unitUnlocked && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-black/20 text-white/80">
                          <Lock className="w-3 h-3" />
                          <span>Locked</span>
                        </span>
                      )}
                    </div>

                    <h2 className="text-base sm:text-lg font-bold tracking-tight leading-snug">
                      {unit.titleLt}
                    </h2>
                    <p
                      className={`text-xs mt-0.5 ${
                        isA2 ? 'text-slate-300' : 'text-emerald-50/90'
                      }`}
                    >
                      {unit.subtitle}
                    </p>
                  </div>

                  {/* Per-Unit 5-Node Completion Counter */}
                  <div
                    className={`shrink-0 rounded-xl px-2.5 py-1.5 text-center border ${
                      isA2
                        ? 'bg-white/5 border-white/10'
                        : 'bg-white/15 border-white/20'
                    }`}
                  >
                    <div className="text-sm font-bold tabular-nums leading-none">
                      {completedNodes.length}/5
                    </div>
                    <div className="text-[9px] font-semibold uppercase tracking-wider opacity-80 mt-0.5">
                      Nodes
                    </div>
                  </div>
                </div>
              </div>

              {/* 5-Node Winding Vertical S-Curve Path */}
              <div className="relative flex flex-col items-center py-6 space-y-7 overflow-x-clip">
                {/* Subtle Vertical Spine Connector */}
                <div
                  className="absolute top-10 bottom-10 left-1/2 -translate-x-1/2 w-0.5 bg-slate-200/80 pointer-events-none"
                  aria-hidden="true"
                />

                {unit.nodes.map((node, nodeIdx) => {
                  const isCompleted = completedNodes.includes(node.id);
                  const unlocked = isNodeUnlocked(unit, nodeIdx, progressMap);
                  const isActive = node.id === activeNodeId;
                  const isCheckpoint = node.nodeType === 'checkpoint';
                  const Icon = NODE_ICONS[node.nodeType];
                  const offsetX = WINDING_OFFSETS[nodeIdx] ?? 0;

                  // Strict Brand Node Styling:
                  // - Completed: Amber (#F59E0B) with crisp Check badge
                  // - Active: Emerald (#10B981) with pulsing ring + "START" pill
                  // - Checkpoint unlocked (not active/completed): Amber (#D97706) ring accent
                  // - Locked: Clean Slate (#E2E8F0)
                  const circleSize = isCheckpoint ? 'w-[74px] h-[74px]' : 'w-16 h-16';
                  const circleClasses = isCompleted
                    ? 'bg-[#F59E0B] text-white border-4 border-amber-200 shadow-md hover:brightness-105'
                    : isActive
                    ? isCheckpoint
                      ? 'bg-[#D97706] text-white border-4 border-amber-200 shadow-lg ring-4 ring-amber-400/35'
                      : 'bg-[#10B981] text-white border-4 border-emerald-200 shadow-lg ring-4 ring-emerald-400/30'
                    : unlocked
                    ? isCheckpoint
                      ? 'bg-white text-[#D97706] border-4 border-[#D97706] shadow-sm hover:bg-amber-50'
                      : 'bg-white text-[#059669] border-4 border-emerald-300 shadow-sm hover:bg-emerald-50'
                    : 'bg-[#E2E8F0] text-slate-400 border-4 border-slate-100 cursor-not-allowed';

                  return (
                    <div
                      key={node.id}
                      className="relative z-10 flex flex-col items-center"
                      style={{ transform: `translateX(${offsetX}px)` }}
                    >
                      {/* Floating START pill on Active Node */}
                      {isActive && (
                        <div className="mb-2 px-3 py-1 rounded-full bg-[#0F172A] text-white text-[10px] font-bold uppercase tracking-wider shadow-md animate-bounce">
                          START
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={!unlocked}
                        onClick={() => {
                          if (!unlocked) return;
                          sounds.playClick();
                          setActiveSession({ module: unit, node });
                        }}
                        aria-label={`Unit ${unit.order} ${node.titleEn}${
                          isCompleted ? ' (Completed)' : unlocked ? '' : ' (Locked)'
                        }`}
                        className={`relative rounded-full flex items-center justify-center transition-all duration-200 ${circleSize} ${circleClasses} ${
                          unlocked ? 'cursor-pointer active:scale-95' : ''
                        }`}
                      >
                        {/* Pulsing ring behind active node */}
                        {isActive && (
                          <span
                            className={`absolute inset-0 rounded-full animate-ping opacity-25 pointer-events-none ${
                              isCheckpoint ? 'bg-[#D97706]' : 'bg-[#10B981]'
                            }`}
                          />
                        )}

                        {!unlocked ? (
                          <Lock className="w-5 h-5" />
                        ) : (
                          <Icon className={isCheckpoint ? 'w-7 h-7' : 'w-6 h-6'} />
                        )}

                        {/* Crisp Check Badge on Completed Nodes */}
                        {isCompleted && (
                          <span className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-[#059669] text-white border-2 border-white flex items-center justify-center shadow-xs">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        )}
                      </button>

                      {/* Clean Node Label */}
                      <div className="mt-2 text-center max-w-[150px]">
                        <div
                          className={`text-xs font-bold leading-tight ${
                            unlocked ? 'text-slate-900' : 'text-slate-400'
                          }`}
                        >
                          {node.titleLt}
                        </div>
                        <div className="text-[10px] font-medium text-slate-500 mt-0.5">
                          {isCheckpoint
                            ? `Boss Exam • ${node.passThreshold}%`
                            : node.titleEn}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Interactive 5-Node Lesson / Exam Runner */}
      {activeSession && (
        <NsaModuleRunner
          module={activeSession.module}
          node={activeSession.node}
          onClose={() => setActiveSession(null)}
          onComplete={handleNodeComplete}
        />
      )}
    </div>
  );
};
