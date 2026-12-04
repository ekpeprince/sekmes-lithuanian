'use client';

import React from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  GraduationCap,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import type { NsaExamScorePayload } from '@/lib/aiste-exam-simulator';
import { getNsaModuleById } from '@/data/curriculum-a1-a2';

interface NsaExamScorecardProps {
  score: NsaExamScorePayload;
}

export const NsaExamScorecard: React.FC<NsaExamScorecardProps> = ({ score }) => {
  const recommendedMod = getNsaModuleById(score.recommendedModuleId);

  const pillars = [
    { label: 'Pronunciation', value: score.breakdown.pronunciation },
    { label: 'Grammar & Cases', value: score.breakdown.grammarAndCases },
    { label: 'Vocabulary', value: score.breakdown.vocabulary },
    { label: 'Task Completion', value: score.breakdown.taskCompletion },
  ];

  return (
    <div className="w-full max-w-xl rounded-3xl bg-white border border-slate-200 shadow-sm overflow-hidden">
      {/* Header Banner */}
      <div
        className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${
          score.passed
            ? 'bg-emerald-50/70 border-emerald-200/80'
            : 'bg-amber-50/60 border-amber-200/80'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              score.passed
                ? 'bg-emerald-600 text-white'
                : 'bg-amber-500 text-white'
            }`}
          >
            {score.passed ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <AlertTriangle className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                NŠA Speaking Exam • {score.targetLevel}
              </span>
            </div>
            <h4 className="text-base font-bold text-slate-900 leading-tight">
              {score.passed ? 'Egzaminas išlaikytas (Passed)' : 'Reikia daugiau praktikos (Not Yet Passed)'}
            </h4>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="text-2xl font-bold text-slate-900 tabular-nums leading-none">
            {score.overallScore}%
          </div>
          <span
            className={`inline-block mt-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${
              score.passed
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {score.passed ? 'Pass (>= 60%)' : 'Target 60%+'}
          </span>
        </div>
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        {/* 4-Pillar Score Breakdown */}
        <div className="grid grid-cols-2 gap-2.5">
          {pillars.map((p) => (
            <div
              key={p.label}
              className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-600">{p.label}</span>
                <span className="font-bold text-slate-900 tabular-nums">{p.value}%</span>
              </div>
              <div className="h-1.5 w-full bg-slate-200/80 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    p.value >= 60 ? 'bg-emerald-600' : 'bg-amber-500'
                  }`}
                  style={{ width: `${Math.max(4, Math.min(100, p.value))}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Strengths */}
        {score.strengths.length > 0 && (
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Strengths</span>
            </div>
            <ul className="space-y-1 text-xs text-slate-700">
              {score.strengths.map((s, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Top 3 Lithuanian Corrections with Full Diacritics */}
        {score.corrections.length > 0 && (
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Top Lithuanian Corrections (Bendrinė kalba)</span>
            </div>
            <div className="space-y-2">
              {score.corrections.slice(0, 3).map((c, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                    <span className="line-through text-slate-500">{c.userSaid}</span>
                    <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="text-emerald-800 bg-emerald-50 border border-emerald-200/70 px-1.5 py-0.5 rounded-md">
                      {c.betterLithuanian}
                    </span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">{c.reason}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* One-Click Jump to Recommended Module in Learn Tab */}
        <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <GraduationCap className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-500">
                Recommended Next Step
              </div>
              <div className="text-xs font-bold text-slate-900 truncate">
                {recommendedMod
                  ? `${recommendedMod.cefr} • ${recommendedMod.titleLt}`
                  : score.recommendedModuleId}
              </div>
            </div>
          </div>

          <Link
            href={`/?module=${score.recommendedModuleId}`}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition shrink-0"
          >
            <span>Open in Learn</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
};
