'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { ProfileDashboard } from '@/components/profile/ProfileDashboard';
import { useIsNativeApp } from '@/hooks/useIsNativeApp';
import {
  ExternalLink,
  Copy,
  Check,
  ShieldCheck,
  Coins,
  ArrowUpRight,
  Globe,
  BarChart3,
  Database,
} from 'lucide-react';

const ISSUER_ADDRESS = 'GBF7L4AEFZPSWZA3DMQBPCS3FK533FRLAM3SG4UUUMOCZBSR3BHMTZND';
const ASSET_CODE = 'LABASCOIN';
const TOTAL_SUPPLY = '100,000,000';

const StellarMark: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2" />
    <path
      d="M3.5 15.5L20.5 8.5M3.5 12L20.5 5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

const TRADING_VENUES = [
  {
    name: 'LOBSTR Swap',
    href: 'https://lobstr.co/swap/XLM/LABASCOIN:GBF7L4AEFZPSWZA3DMQBPCS3FK533FRLAM3SG4UUUMOCZBSR3BHMTZND',
    primary: true,
  },
  {
    name: 'StellarTerm',
    href: 'https://stellarterm.com/exchange/LABASCOIN-GBF7L4AEFZPSWZA3DMQBPCS3FK533FRLAM3SG4UUUMOCZBSR3BHMTZND/XLM-native',
    primary: false,
  },
  {
    name: 'Scopuly',
    href: 'https://scopuly.com/trade/LABASCOIN-XLM/GBF7L4AEFZPSWZA3DMQBPCS3FK533FRLAM3SG4UUUMOCZBSR3BHMTZND/native',
    primary: false,
  },
  {
    name: 'AMM Pool',
    href: 'https://stellar.expert/explorer/public/liquidity-pool/1a886a34bc7712a9691692b5da494d092ae84f5d0e0804d8baa46c9fbdc214f3',
    primary: false,
  },
];

export default function TokenPortalPage() {
  const isNativeApp = useIsNativeApp();
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(ISSUER_ADDRESS);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex-1 w-full bg-[#f8fafc] min-h-screen text-slate-800 antialiased">
      {/* Clean Mobile-Only 56px Sticky Header (matches Profile, Practice & Aistė) */}
      <header className="sticky top-0 z-30 flex md:hidden items-center justify-between h-14 px-4 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="flex items-center gap-2">
          <Coins className="h-4 w-4 text-[#D97706] shrink-0" />
          <h1 className="text-lg font-bold tracking-tight text-slate-900">
            {isNativeApp ? 'Study Perks & Coins' : '$LABAS Wallet'}
          </h1>
        </div>
        {!isNativeApp && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-[#059669] text-[11px] font-semibold">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            <span>Mainnet</span>
          </span>
        )}
      </header>

      <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-28 space-y-6">
        {/* Desktop Page Title */}
        <div className="hidden md:flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {isNativeApp ? 'Study Perks & Coins' : '$LABAS Wallet & Asset'}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {isNativeApp
                ? 'Earn Study Coins through Lithuanian lessons and spend them on in-app perks.'
                : 'Earn $LABASCOIN through Lithuanian lessons and settle natively on Stellar Mainnet.'}
            </p>
          </div>
          {!isNativeApp && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-slate-200/80 text-xs font-semibold text-slate-700 shrink-0">
              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
              <span>Stellar Mainnet</span>
            </span>
          )}
        </div>

        {/* 1. Interactive Balance / Wallet Card */}
        <ProfileDashboard mode="wallet" />

        {!isNativeApp && (
          <>
        {/* 2. Unified Asset Overview, Key Specs & Verified Issuer (Single Clean Surface) */}
        <section
          aria-label="$LABASCOIN Asset Overview"
          className="rounded-2xl bg-white border border-slate-200/80 overflow-hidden"
        >
          {/* Asset Header */}
          <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="relative h-12 w-12 rounded-xl bg-slate-50 border border-slate-200/80 p-1.5 shrink-0 flex items-center justify-center">
                <Image
                  src="/icons/icon-512.png"
                  alt="LabasApp"
                  width={40}
                  height={40}
                  priority
                  className="h-full w-full object-contain rounded-lg"
                />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold tracking-tight text-slate-900">
                    $LABASCOIN
                  </h2>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
                    <ShieldCheck className="w-3 h-3 text-[#059669]" />
                    <span>SEP-0001 Verified</span>
                  </span>
                </div>
                <p className="mt-1 text-xs sm:text-sm text-slate-500 leading-relaxed max-w-lg">
                  The native reward and utility asset of LabasApp, issued on Stellar with fixed supply and instant settlement.
                </p>
              </div>
            </div>

            <a
              href="https://lobstr.co/assets/LABASCOIN:GBF7L4AEFZPSWZA3DMQBPCS3FK533FRLAM3SG4UUUMOCZBSR3BHMTZND"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors duration-150 shrink-0 cursor-pointer"
            >
              <StellarMark className="w-3.5 h-3.5 text-emerald-400" />
              <span>Trade on LOBSTR</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
            </a>
          </div>

          {/* 4-Column Key Specs Strip */}
          <div className="border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
            <div className="px-5 py-4">
              <span className="text-[11px] font-medium text-slate-400 block">Fixed Supply</span>
              <span className="text-base font-bold text-slate-900 tracking-tight tabular-nums block mt-0.5">
                {TOTAL_SUPPLY}
              </span>
              <span className="text-[11px] text-slate-500 block mt-0.5">Zero inflation</span>
            </div>

            <div className="px-5 py-4">
              <span className="text-[11px] font-medium text-slate-400 block">Asset Code</span>
              <span className="text-base font-mono font-bold text-slate-900 tracking-tight block mt-0.5">
                {ASSET_CODE}
              </span>
              <span className="text-[11px] text-slate-500 block mt-0.5">Alphanum12</span>
            </div>

            <div className="px-5 py-4">
              <span className="text-[11px] font-medium text-slate-400 block">Network Fee</span>
              <span className="text-base font-bold text-slate-900 tracking-tight tabular-nums block mt-0.5">
                &lt; $0.00001
              </span>
              <span className="text-[11px] text-[#059669] font-medium block mt-0.5">
                Gasless for learners
              </span>
            </div>

            <div className="px-5 py-4">
              <span className="text-[11px] font-medium text-slate-400 block">Settlement</span>
              <span className="text-base font-bold text-slate-900 tracking-tight tabular-nums block mt-0.5">
                3.5s
              </span>
              <span className="text-[11px] text-slate-500 block mt-0.5">Stellar finality</span>
            </div>
          </div>

          {/* Verified Issuer Row (Single Source of Truth) */}
          <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 block">
                Issuer Anchor Account
              </span>
              <code className="font-mono text-xs text-slate-700 break-all mt-0.5 block select-all">
                {ISSUER_ADDRESS}
              </code>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200/90 text-slate-700 text-xs font-semibold transition-colors duration-150 shrink-0 cursor-pointer self-start sm:self-center"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#059669]" />
                  <span className="text-[#059669]">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                  <span>Copy Key</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* 3. Protocol Utility & Swap Access (Clean Divided Rows) */}
        <section
          aria-label="How $LABASCOIN Works"
          className="rounded-2xl bg-white border border-slate-200/80 overflow-hidden"
        >
          <div className="px-5 sm:px-6 py-4 border-b border-slate-100">
            <h2 className="text-sm font-bold tracking-tight text-slate-900">
              How $LABASCOIN Works
            </h2>
          </div>

          <div className="divide-y divide-slate-100">
            <div className="px-5 sm:px-6 py-4 flex items-start gap-3.5">
              <span className="text-xs font-mono font-semibold text-slate-400 pt-0.5 tabular-nums shrink-0">
                01
              </span>
              <div className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                <strong className="font-semibold text-slate-900">Proof-of-Learning Rewards:</strong>{' '}
                Earn $LABAS automatically by completing NŠA lessons and Aistė speaking drills. Every 100 XP converts to 1.00 $LABAS, sponsored gasless on Stellar.
              </div>
            </div>

            <div className="px-5 sm:px-6 py-4 flex items-start gap-3.5">
              <span className="text-xs font-mono font-semibold text-slate-400 pt-0.5 tabular-nums shrink-0">
                02
              </span>
              <div className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                <strong className="font-semibold text-slate-900">In-App Perks &amp; Buybacks:</strong>{' '}
                Redeem $LABAS for heart refills, streak freezes, and a 20% discount on LabasApp Pro. Protocol revenue periodically buys back tokens from the DEX.
              </div>
            </div>

            <div className="px-5 sm:px-6 py-4 flex items-start gap-3.5">
              <span className="text-xs font-mono font-semibold text-slate-400 pt-0.5 tabular-nums shrink-0">
                03
              </span>
              <div className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                <strong className="font-semibold text-slate-900">24/7 Stellar DEX Liquidity:</strong>{' '}
                Swap XLM for $LABASCOIN directly on LOBSTR, StellarTerm, or Scopuly by searching{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
                  labasapp.com
                </code>
                , or provide liquidity to earn 0.30% AMM swap fees.
              </div>
            </div>
          </div>

          {/* Exchange & Liquidity Venues Row */}
          <div className="border-t border-slate-100 bg-slate-50/50 px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500">
              Trade &amp; Liquidity Venues
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {TRADING_VENUES.map((venue) => (
                <a
                  key={venue.name}
                  href={venue.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1 h-9 px-3 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                    venue.primary
                      ? 'bg-slate-900 hover:bg-slate-800 text-white'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200/90'
                  }`}
                >
                  <span>{venue.name}</span>
                  <ArrowUpRight
                    className={`w-3.5 h-3.5 ${
                      venue.primary ? 'text-slate-400' : 'text-slate-400'
                    }`}
                  />
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Minimal Verification Footer */}
        <footer className="pt-2 border-t border-slate-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <span>Home Domain:</span>
            <span className="font-semibold text-slate-800">labasapp.com</span>
          </div>

          <div className="flex flex-wrap items-center gap-4 font-medium">
            <a
              href="https://labasapp.com/.well-known/stellar.toml"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-slate-600 hover:text-[#059669] transition-colors"
            >
              <Globe className="w-3.5 h-3.5 text-slate-400" />
              <span>stellar.toml</span>
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </a>

            <a
              href="https://stellar.expert/explorer/public/asset/LABASCOIN-GBF7L4AEFZPSWZA3DMQBPCS3FK533FRLAM3SG4UUUMOCZBSR3BHMTZND"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-slate-600 hover:text-[#059669] transition-colors"
            >
              <BarChart3 className="w-3.5 h-3.5 text-slate-400" />
              <span>Stellar.expert</span>
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </a>

            <a
              href="https://horizon.stellar.org/assets?asset_code=LABASCOIN&asset_issuer=GBF7L4AEFZPSWZA3DMQBPCS3FK533FRLAM3SG4UUUMOCZBSR3BHMTZND"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-slate-600 hover:text-[#059669] transition-colors"
            >
              <Database className="w-3.5 h-3.5 text-slate-400" />
              <span>Horizon API</span>
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </a>
          </div>
        </footer>
          </>
        )}
      </div>
    </div>
  );
}
