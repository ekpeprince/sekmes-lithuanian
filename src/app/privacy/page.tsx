import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

export const metadata = {
  title: 'Privacy Policy • LabasApp',
  description: 'Privacy Policy, Microphone Usage, and Account Deletion standards for LabasApp.',
  alternates: {
    canonical: 'https://labasapp.com/privacy',
  },
};

export default function PrivacyPage() {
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
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900">Privacy Policy</h1>
            <p className="text-xs text-slate-500 font-semibold">
              Last updated: December 5, 2026 • LabasApp by Esor Technology (https://labasapp.com)
            </p>
          </div>
        </div>

        <div className="prose prose-slate text-sm leading-relaxed space-y-5 text-slate-700">
          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-2">1. Overview</h2>
            <p>
              Welcome to <strong>LabasApp</strong>, operated by <strong>Esor Technology</strong> (accessible on iOS, Android, and web at{' '}
              <a href="https://labasapp.com" className="text-emerald-600 underline">
                https://labasapp.com
              </a>
              ). We respect your privacy and are committed to protecting the personal data of our Lithuanian language learners. This Privacy Policy explains what data we collect, how we use it, and how you can permanently delete your account and data at any time.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-2">2. Information We Collect</h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Account Information:</strong> When you sign in with Apple, Google, or email, authentication is handled securely by Google Firebase Authentication. Depending on your chosen sign-in provider, we store your user ID, display name, email address (or Apple Private Relay email), and profile photo URL. We never store raw passwords.
              </li>
              <li>
                <strong>Learning Progress &amp; Exam Records:</strong> Your completed NŠA A1–A2 curriculum nodes, quiz scores, speaking exam scorecards, streak count, XP points, and mistake review items are stored in Google Cloud Firestore to sync your progress across devices.
              </li>
              <li>
                <strong>Microphone &amp; Voice Audio:</strong> When you use Aistė&apos;s live voice tutor or speaking practice, microphone audio is streamed in real time to Google Gemini AI strictly for speech recognition and conversational responses. LabasApp does not permanently store or sell raw voice recordings.
              </li>
              <li>
                <strong>Leaderboards &amp; Multiplayer:</strong> In weekly League standings and 1v1 Battles, only your display name, optional city, streak, and XP score are shown to other learners.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-2">3. How We Use Your Information</h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>Syncing your NŠA curriculum progress, XP, and daily study streaks across iOS, Android, and web.</li>
              <li>Providing grounded Lithuanian grammar feedback, writing grading, and live oral exam simulations via Aistė.</li>
              <li>Operating real-time weekly League rankings and 1v1 vocabulary battles.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-2">4. Third-Party Service Providers</h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Google Firebase (Authentication &amp; Cloud Firestore):</strong> Encrypted authentication and cloud database storage.
              </li>
              <li>
                <strong>Google Gemini AI:</strong> Real-time voice tutoring, pronunciation transcription, grammar explanations, and writing rubric evaluation.
              </li>
              <li>
                <strong>Apple &amp; Google OAuth:</strong> Optional federated sign-in providers.
              </li>
            </ul>
            <p className="mt-2">We do not sell your personal information or share it with third-party advertisers.</p>
          </section>

          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-2">5. Data Retention &amp; Permanent Account Deletion</h2>
            <p>
              We retain your account data only while your account remains active. You can permanently delete your account and all associated cloud data directly inside the app at any time:
            </p>
            <ol className="list-decimal pl-5 space-y-1 mt-2">
              <li>Open the <strong>Profile</strong> tab in LabasApp.</li>
              <li>Tap <strong>Delete Account</strong> (also available under Settings).</li>
              <li>Type <strong>DELETE</strong> and confirm to immediately and permanently remove your Firebase Authentication record and all Firestore data (curriculum progress, exam attempts, XP, and profile records).</li>
            </ol>
            <p className="mt-2">
              You may also request manual account or data deletion by emailing{' '}
              <a href="mailto:info@labasapp.com" className="text-emerald-600 font-bold underline">
                info@labasapp.com
              </a>
              .
            </p>
          </section>

          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-2">6. Contact Us</h2>
            <p>
              For any privacy questions or data deletion requests, contact us at:{' '}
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
