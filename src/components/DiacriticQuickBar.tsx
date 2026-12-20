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
      className={`grid grid-cols-5 gap-2 w-full ${className}`}
      role="group"
      aria-label="Lithuanian diacritic characters"
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => setUppercase((prev) => !prev)}
        aria-label="Toggle uppercase diacritics"
        aria-pressed={uppercase}
        className={`min-h-[44px] rounded-xl border text-sm font-semibold inline-flex items-center justify-center transition-colors duration-150 cursor-pointer active:scale-[0.97] disabled:opacity-40 ${
          uppercase
            ? 'bg-[#059669] border-[#059669] text-white'
            : 'bg-slate-50 border-slate-200/90 text-slate-600 hover:bg-slate-100'
        }`}
      >
        <ArrowUp className="w-4 h-4" />
      </button>

      {LITHUANIAN_DIACRITICS.map((ch) => {
        const display = uppercase ? ch.toUpperCase() : ch;
        return (
          <button
            key={ch}
            type="button"
            disabled={disabled}
            onClick={() => onInsert(display)}
            className="min-h-[44px] rounded-xl border border-slate-200/90 bg-white hover:border-[#059669]/60 hover:bg-emerald-50/70 hover:text-[#059669] active:scale-[0.97] text-base font-semibold text-slate-800 inline-flex items-center justify-center transition-colors duration-150 cursor-pointer disabled:opacity-40"
          >
            {display}
          </button>
        );
      })}
    </div>
  );
};
