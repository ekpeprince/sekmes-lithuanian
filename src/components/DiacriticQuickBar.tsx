'use client';

import React, { useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { LITHUANIAN_DIACRITICS } from '@/data/curriculum-a1-a2';

interface DiacriticQuickBarProps {
  onInsert: (char: string) => void;
  disabled?: boolean;
  className?: string;
}

export const DiacriticQuickBar: React.FC<DiacriticQuickBarProps> = ({
  onInsert,
  disabled = false,
  className = '',
}) => {
  const [uppercase, setUppercase] = useState(false);

  return (
    <div
      className={`flex items-center gap-1 flex-wrap ${className}`}
      role="group"
      aria-label="Lithuanian diacritic characters"
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => setUppercase((prev) => !prev)}
        aria-label="Toggle uppercase diacritics"
        aria-pressed={uppercase}
        className={`h-9 min-w-[34px] px-2 rounded-lg border text-xs font-semibold inline-flex items-center justify-center transition cursor-pointer disabled:opacity-40 ${
          uppercase
            ? 'bg-emerald-600 border-emerald-600 text-white'
            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
        }`}
      >
        <ArrowUp className="w-3.5 h-3.5" />
      </button>

      {LITHUANIAN_DIACRITICS.map((ch) => {
        const display = uppercase ? ch.toUpperCase() : ch;
        return (
          <button
            key={ch}
            type="button"
            disabled={disabled}
            onClick={() => onInsert(display)}
            className="h-9 min-w-[34px] flex-1 sm:flex-none px-2.5 rounded-lg border border-slate-200 bg-white hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800 active:scale-95 text-sm font-semibold text-slate-800 transition cursor-pointer disabled:opacity-40"
          >
            {display}
          </button>
        );
      })}
    </div>
  );
};
