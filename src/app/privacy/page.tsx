import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck, ArrowRight, Trash2 } from 'lucide-react';
import { HashScrollHandler } from '@/components/HashScrollHandler';

export const metadata = {
  title: 'Privacy Policy • LabasApp by Esor Technology',
  description:
    'Privacy Policy, Microphone Usage, Data Safety, and Permanent Account Deletion for LabasApp by Esor Technology.',
  alternates: {
    canonical: 'https://labasapp.com/privacy',
  },
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#f8fafc] py-8 sm:py-12 px-4 sm:px-6 pb-24">
      <HashScrollHandler />
      <div className="max-w-3xl mx-auto bg-white rounded-2xl p-6 sm:p-10 border border-slate-200/80">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#059669] transition-colors mb-6"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to LabasApp</span>
        </Link>

        <div className="flex items-center gap-3.5 mb-6 pb-5 border-b border-slate-100">
          <div className="h-11 w-11 rounded-xl bg-emerald-50 border border-emerald-200/80 text-[#059669] flex items-center justify-center shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Privacy Policy
            </h1>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Last updated: December 21, 2026 &middot; LabasApp by Esor Technology (https://labasapp.com)
            </p>
          </div>
        </div>

        <div className="prose prose-slate text-sm leading-relaxed space-y-6 text-slate-700">
          <section>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 mb-2">1. Overview</h2>
            <p>
              Welcome to <strong>LabasApp</strong>, operated by <strong>Esor Technology</strong>{' '}
              (accessible on Android, iOS, and web at{' '}
              <a href="https://labasapp.com" className="text-[#059669] font-medium underline">
                https://labasapp.com
              </a>
              ). We respect your privacy and are committed to protecting the personal data of our
              Lithuanian language learners. This Privacy Policy explains what data we collect, how
              we process it, and how you can permanently delete your account and data at any time.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 mb-2">
              2. Information We Collect
            </h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>Account Information:</strong> When you sign in with Email/Password, Google
                Sign-In, or Sign in with Apple, authentication is managed by Google Firebase
                Authentication. Depending on your chosen provider, we store your user ID, display
                name, email address (or Apple Private Relay email), and profile photo URL. We never
                store raw passwords.
              </li>
              <li>
                <strong>Learning Progress &amp; Exam Records:</strong> Your completed NŠA A1–A2
                curriculum nodes, quiz scores, speaking exam scorecards, streak count, XP points,
                and mistake review items are stored in Google Cloud Firestore to sync your progress
                across devices.
              </li>
              <li>
                <strong>Microphone &amp; Live Voice Audio (Ephemeral):</strong> When you use
                Aistė&apos;s live voice tutor or speaking practice, microphone audio is streamed in
                real time over encrypted HTTPS/WSS to Google Gemini AI strictly for speech
                recognition and conversational replies. LabasApp does <strong>not</strong>{' '}
                permanently store raw voice recordings on our servers; text transcripts and exam
                scorecards may be saved in your session history or Firestore progress so you can
                review them. LabasApp does <strong>not</strong> access your device camera.
              </li>
              <li>
                <strong>Leaderboards &amp; Multiplayer:</strong> In weekly League standings and 1v1
                Battles, only your display name, optional city, streak, and XP score are displayed
                to other learners.
              </li>
              <li>
                <strong>Optional $LABAS Stellar Wallet Identifiers:</strong> If you choose to link
                a public Stellar wallet address (G-address) to withdraw $LABASCOIN rewards, we store
                that public key and claim history in Firestore. We never ask for or store wallet
                secret keys or seed phrases.
              </li>
              <li>
                <strong>App Interactions &amp; Diagnostics:</strong> To measure lesson completion
                and improve app reliability, LabasApp logs basic interaction events (such as page
                views, lesson starts/completions, pronunciation drills, an anonymous device ID,
                browser/device user-agent, language, and viewport size) to our Cloud Firestore{' '}
                <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">user_events</code>{' '}
                collection. We do not use third-party advertising SDKs or sell this data.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 mb-2">
              3. How We Use Your Information
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                Syncing your NŠA A1–A2 curriculum progress, XP, mistakes, and daily study streaks
                across Android, iOS, and web.
              </li>
              <li>
                Providing grounded Lithuanian grammar feedback, writing rubric grading, and live
                oral exam simulations via Aistė.
              </li>
              <li>
                Operating real-time weekly League rankings, 1v1 vocabulary battles, and optional
                Stellar Mainnet $LABASCOIN reward claims.
              </li>
              <li>Maintaining app security, preventing abuse, and diagnosing technical issues.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 mb-2">
              4. Third-Party Service Providers &amp; Transport Security
            </h2>
            <p className="mb-2">
              All network traffic between LabasApp and our servers/providers is encrypted in transit
              using HTTPS/TLS and WSS (cleartext traffic is disabled on Android and iOS).
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Google Firebase (Authentication &amp; Cloud Firestore):</strong> Encrypted
                authentication and cloud database storage.
              </li>
              <li>
                <strong>Google Gemini AI:</strong> Real-time ephemeral voice tutoring, speech
                transcription, translation, grammar explanations, and writing rubric evaluation.
              </li>
              <li>
                <strong>Google &amp; Apple OAuth:</strong> Optional federated sign-in providers.
              </li>
              <li>
                <strong>Stellar Network (Optional):</strong> Public blockchain settlement only when
                a user voluntarily links a Stellar public address and requests a $LABASCOIN claim.
              </li>
            </ul>
            <p className="mt-2">
              We do not sell your personal information or share it with third-party advertisers.
            </p>
          </section>

          <section id="delete-account" className="scroll-mt-24 space-y-3">
            <h2 className="text-lg font-bold tracking-tight text-slate-900">
              5. Data Retention &amp; Permanent Account Deletion
            </h2>
            <p>
              We retain your account data only while your account remains active. LabasApp does not
              use temporary deactivation or freezing — account deletion is permanent.
            </p>

            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <Trash2 className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900 text-sm">
                    Dedicated Account Deletion Page (Web &amp; In-App)
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Delete your account immediately inside <strong>Profile &rarr; Delete Account</strong>{' '}
                    (type <strong>DELETE</strong> to confirm), or submit a web/email deletion
                    request without opening the app — processed within <strong>30 days</strong>.
                  </p>
                </div>
              </div>
              <Link
                href="/delete-account"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors no-underline"
              >
                <span>Open Account Deletion Instructions</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Deleting your account permanently removes your Firebase Authentication record, user
              profile, optional linked Stellar wallet address from our database, NŠA curriculum
              progress, quiz scores, XP, streaks, speaking exam scorecards, mistake reviews, and
              League/battle records. Limited exceptions apply only where required: server security
              logs (retained up to 90 days), statutory tax/billing records if applicable (up to 7
              years), and public on-chain Stellar blockchain transactions (immutable by nature of
              public blockchains).
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 mb-2">6. Contact Us</h2>
            <p>
              For any privacy questions or data deletion requests regarding{' '}
              <strong>LabasApp</strong>, contact <strong>Esor Technology</strong> at:{' '}
              <a
                href="mailto:info@labasapp.com"
                className="text-[#059669] font-semibold underline"
              >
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
