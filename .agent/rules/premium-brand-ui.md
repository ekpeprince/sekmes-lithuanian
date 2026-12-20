---
trigger: always_on
---

# Esor Technology / LabasApp — Executive UI & Brand Design Standard

## Positioning
We operate as a category-leading, multi-million-dollar technology company. Every screen, component, and interaction must look and feel like a flagship consumer product (comparable in craft to Stripe, Linear, Airbnb, or Duolingo).

## Strict Anti-Slop Prohibitions (NEVER DO THESE)
- **No generic AI gradients:** Never use default purple, indigo, or neon-cyan gradients or glowing "cyberpunk/SaaS" backgrounds.
- **No cookie-cutter card grids:** Do not wrap every section in identical `rounded-xl shadow-md border bg-white` boxes. Use layout, whitespace, and subtle dividers to create hierarchy.
- **No emoji UI:** Never use emojis as functional icons or section headers. Use crisp, consistent vector icons (e.g., Lucide) with uniform stroke weight.
- **No visual clutter:** Avoid badge overload, competing CTAs on the same screen, or dense walls of text.
- **No sloppy spacing:** Never use arbitrary mismatched padding or cramped margins.

## Required Design Craft
1. **Color Discipline (60 / 30 / 10 Rule):**
   - **60%** clean neutral canvas (crisp off-white or deep refined slate, never harsh `#000000`).
   - **30%** subtle structural surfaces with hairline `1px` low-opacity borders instead of heavy drop shadows.
   - **10%** intentional brand accent reserved strictly for primary actions, active states, and key progress indicators.
2. **Typography & Hierarchy:**
   - Use strong contrast between display headings (tight letter-spacing, bold weight) and body copy (relaxed line-height, muted secondary text color).
   - Use `tabular-nums` for all scores, XP, streaks, timers, and leaderboards.
3. **Spacing & Layout:**
   - Follow a strict 4px/8px spacing rhythm with generous breathing room.
   - Design mobile-first for Capacitor (iOS & Android): minimum `44px × 44px` touch targets, safe-area inset awareness (`env(safe-area-inset-*)`), and zero horizontal overflow.
4. **Tactile Polish:**
   - Include subtle, fast hover/active states (`150ms–200ms` transitions), clean skeleton loaders instead of bare spinners, and thoughtful empty states.
5. **Linguistic Precision (LabasApp):**
   - Preserve exact Lithuanian diacritics (`ą, č, ę, ė, į, š, ų, ū, ž`) and proper *Bendrinė lietuvių kalba* casing across all UI labels and lesson content.

## Pre-Output Check
Before finalizing any UI code, audit the layout for visual restraint, alignment, contrast, and mobile ergonomics. If it looks like a generic Tailwind template, refine it before presenting.
