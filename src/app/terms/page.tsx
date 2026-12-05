import React from 'react';
import Link from 'next/link';
import { ArrowLeft, BookOpen } from 'lucide-react';

export const metadata = {
  title: 'Terms of Service • LabasApp',
  description: 'Terms of Service and conditions of use for LabasApp on iOS, Android, and web.',
  alternates: {
    canonical: 'https://labasapp.com/terms',
  },
};

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-white rounded-3xl p-6 sm:p-10 border border-slate-200 shadow-xs">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-emerald-600 transition-colors mb-6"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to LabasApp</span>
        </Link>

        <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-100">
          <div className="h-12 w-12 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
            <BookOpen className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900">Terms of Service</h1>
            <p className="text-xs text-slate-500 font-semibold">
              Last updated: December 5, 2026 • LabasApp by Esor Technology (https://labasapp.com)
            </p>
          </div>
        </div>

        <div className="prose prose-slate text-sm leading-relaxed space-y-5 text-slate-700">
          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-2">1. Acceptance of Terms</h2>
            <p>
              By accessing or using <strong>LabasApp</strong> on iOS, Android, or web (
              <a href="https://labasapp.com" className="text-emerald-600 underline">
                https://labasapp.com
              </a>
              ), you agree to be bound by these Terms of Service and our{' '}
              <Link href="/privacy" className="text-emerald-600 underline">
                Privacy Policy
              </Link>
              .
            </p>
          </section>

          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-2">2. Educational Purpose</h2>
            <p>
              LabasApp provides Lithuanian language learning tools, NŠA A1–A2 practice curricula, AI speaking simulations with Aistė, and interactive grammar drills for personal, non-commercial study. Practice exam scores are educational estimates and do not constitute an official certificate from the National Agency for Education (NŠA).
            </p>
          </section>

          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-2">3. Accounts &amp; Termination</h2>
            <p>
              You are responsible for maintaining the confidentiality of your login credentials (Apple, Google, or email). You may permanently delete your account and all cloud progress at any time from the Profile tab inside the app.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-2">4. User Conduct</h2>
            <p>
              When participating in weekly Leagues, 1v1 Battles, or AI tutor sessions, you agree not to submit abusive, defamatory, or illegal content, or attempt to manipulate leaderboard scores.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-2">5. Intellectual Property</h2>
            <p>
              All trademarks, curriculum structures, logos, software, and audio interfaces are the property of LabasApp or its licensors.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-2">6. Contact Information</h2>
            <p>
              For questions regarding these Terms, contact us at:{' '}
              <a href="mailto:info@labasapp.com" className="text-emerald-600 font-bold underline">
                info@labasapp.com
              </a>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
