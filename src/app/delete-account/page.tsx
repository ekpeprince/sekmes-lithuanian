import React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Trash2,
  Mail,
  ShieldAlert,
  CheckCircle2,
  Clock,
  ExternalLink,
  Smartphone,
} from 'lucide-react';

export const metadata = {
  title: 'Delete Account • LabasApp by Esor Technology',
  description:
    'Request permanent deletion of your LabasApp account and personal data operated by Esor Technology.',
  alternates: {
    canonical: 'https://labasapp.com/delete-account',
  },
};

const MAILTO_SUBJECT = encodeURIComponent('LabasApp Account Deletion Request');
const MAILTO_BODY = encodeURIComponent(
  [
    'Hello Esor Technology Support,',
    '',
    'Please permanently delete my LabasApp account and all associated personal data.',
    '',
    'Registered email address (or Apple Private Relay email): ',
    'Sign-in method (Email/Password, Google Sign-In, or Sign in with Apple): ',
    '',
    'I understand this action is permanent and cannot be undone.',
  ].join('\n')
);

export default function DeleteAccountPage() {
  return (
    <div className="min-h-screen bg-[#f8fafc] py-8 sm:py-12 px-4 sm:px-6 pb-24">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl p-6 sm:p-10 border border-slate-200/80 space-y-8">
        {/* Top Back Link */}
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/privacy"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#059669] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Privacy Policy</span>
          </Link>
          <Link
            href="/"
            className="text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors"
          >
            LabasApp Home
          </Link>
        </div>

        {/* Header: App Name + Developer Name matching Google Play */}
        <header className="flex items-start gap-3.5 pb-6 border-b border-slate-100">
          <div className="h-11 w-11 rounded-xl bg-rose-50 border border-rose-200/80 text-rose-600 flex items-center justify-center shrink-0 mt-0.5">
            <Trash2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
              LabasApp &middot; Esor Technology
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-0.5">
              Delete Your LabasApp Account
            </h1>
            <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
              Permanently delete your <strong>LabasApp</strong> account and associated personal data
              operated by <strong>Esor Technology</strong>. You can submit a deletion request from
              this web page without opening or reinstalling the app.
            </p>
          </div>
        </header>

        {/* Section 1: Web / Email Request Steps (No App Required, All Sign-In Providers) */}
        <section aria-labelledby="web-deletion-steps" className="space-y-4">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-[#059669] shrink-0" />
            <h2
              id="web-deletion-steps"
              className="text-lg font-bold tracking-tight text-slate-900"
            >
              How to Request Account Deletion (Web — No App Required)
            </h2>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed">
            This process works for all LabasApp sign-in methods:{' '}
            <strong className="text-slate-900">Email &amp; Password</strong>,{' '}
            <strong className="text-slate-900">Google Sign-In</strong>, and{' '}
            <strong className="text-slate-900">Sign in with Apple</strong>.
          </p>

          <ol className="list-decimal pl-5 space-y-2.5 text-sm text-slate-700 leading-relaxed">
            <li>
              Send an email to{' '}
              <a
                href={`mailto:info@labasapp.com?subject=${MAILTO_SUBJECT}&body=${MAILTO_BODY}`}
                className="font-semibold text-[#059669] hover:text-[#047857] underline"
              >
                info@labasapp.com
              </a>{' '}
              with the subject line <strong>&ldquo;LabasApp Account Deletion Request&rdquo;</strong>.
            </li>
            <li>
              Send the email from the address registered to your LabasApp account (for{' '}
              <strong>Sign in with Apple</strong>, include your Apple ID or Private Relay address
              ending in <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">@privaterelay.appleid.com</code>;
              for <strong>Google Sign-In</strong>, use your Google email address).
            </li>
            <li>
              State your sign-in method (Email/Password, Google, or Apple) so our team can verify
              account ownership and process your deletion.
            </li>
            <li>
              We will permanently delete your account and cloud data and send a confirmation email
              within <strong>30 days</strong>.
            </li>
          </ol>

          <div className="pt-1">
            <a
              href={`mailto:info@labasapp.com?subject=${MAILTO_SUBJECT}&body=${MAILTO_BODY}`}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold transition-colors duration-150"
            >
              <Mail className="h-4 w-4 shrink-0" />
              <span>Email Deletion Request to info@labasapp.com</span>
            </a>
          </div>
        </section>

        {/* Section 2: Instant Self-Serve Option Inside the App */}
        <section
          aria-labelledby="in-app-deletion-steps"
          className="rounded-xl bg-slate-50/80 border border-slate-200/80 p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-slate-700 shrink-0" />
            <h2
              id="in-app-deletion-steps"
              className="text-sm font-bold tracking-tight text-slate-900"
            >
              Optional: Instant Self-Serve Deletion Inside LabasApp
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            If you are already signed into LabasApp on Android, iOS, or web, you can delete your
            account immediately:
          </p>
          <ol className="list-decimal pl-5 space-y-1.5 text-xs sm:text-sm text-slate-700 leading-relaxed">
            <li>
              Open the <strong>Profile</strong> tab in LabasApp.
            </li>
            <li>
              Tap <strong>Delete Account</strong> at the bottom of the Profile screen.
            </li>
            <li>
              Type <strong>DELETE</strong> and confirm to immediately and permanently remove your
              account and cloud data.
            </li>
          </ol>
        </section>

        {/* Section 3: What Gets Deleted vs. What Is Retained */}
        <section aria-labelledby="deleted-vs-retained" className="space-y-4">
          <h2
            id="deleted-vs-retained"
            className="text-lg font-bold tracking-tight text-slate-900"
          >
            What Gets Deleted vs. What Is Retained
          </h2>

          <div className="rounded-xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
            {/* Permanently Deleted */}
            <div className="p-5 space-y-2.5">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#059669] shrink-0" />
                <h3 className="text-sm font-bold text-slate-900">Permanently Deleted Data</h3>
              </div>
              <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                <li>
                  <strong>Authentication Account:</strong> Your Google Firebase Authentication
                  record (UID, login credentials/OAuth linkage for Email/Password, Google Sign-In,
                  or Sign in with Apple).
                </li>
                <li>
                  <strong>User Profile:</strong> Display name, email address (or Apple Private Relay
                  email), profile photo URL, optional city, and any linked Stellar public wallet
                  address stored in your profile.
                </li>
                <li>
                  <strong>Learning &amp; Exam Data:</strong> NŠA A1–A2 curriculum progress, quiz
                  scores, XP, daily streaks, hearts, speaking exam scorecards, and saved mistake
                  reviews.
                </li>
                <li>
                  <strong>League &amp; Multiplayer Records:</strong> Weekly League standings and 1v1
                  vocabulary battle records associated with your user ID.
                </li>
              </ul>
            </div>

            {/* Retained Exceptions */}
            <div className="p-5 bg-slate-50/50 space-y-2.5">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-slate-600 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900">
                  Limited Data Retained (Only Where Applicable)
                </h3>
              </div>
              <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                <li>
                  <strong>Public Stellar Blockchain Transactions (Immutable):</strong> If you
                  previously withdrew <code className="text-xs bg-white px-1 py-0.5 rounded border border-slate-200">$LABASCOIN</code>{' '}
                  or received sponsored XLM on Stellar Mainnet, those on-chain transactions remain
                  on the public Stellar ledger by nature of blockchain technology. We permanently
                  delete your linked wallet address from LabasApp&apos;s database so it is no longer
                  associated with your account.
                </li>
                <li>
                  <strong>Security &amp; Fraud Prevention Logs:</strong> Server infrastructure and
                  abuse-prevention logs may be retained for up to <strong>90 days</strong> before
                  automatic rotation.
                </li>
                <li>
                  <strong>Tax &amp; Billing Records (If Applicable):</strong> Any statutory financial
                  or tax compliance records required by law are retained only for the mandatory
                  legal period (up to <strong>7 years</strong>).
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Section 4: Permanence, Timeline & Subscriptions */}
        <section className="space-y-3">
          <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-4 flex items-start gap-3">
            <ShieldAlert className="h-4 w-4 text-[#D97706] shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-slate-700 leading-relaxed space-y-1.5">
              <p>
                <strong className="text-slate-900">Permanent Deletion Only:</strong> LabasApp does
                not use temporary deactivation or account freezing. Once deleted, your account and
                learning progress cannot be recovered.
              </p>
              <p>
                <strong className="text-slate-900">Processing Timeline:</strong> Self-serve in-app
                deletion is processed <strong>immediately</strong>. Manual web/email deletion
                requests sent to{' '}
                <a
                  href="mailto:info@labasapp.com"
                  className="font-semibold text-[#059669] underline"
                >
                  info@labasapp.com
                </a>{' '}
                are completed within <strong>30 days</strong>.
              </p>
              <p>
                <strong className="text-slate-900">Active Subscriptions:</strong> Deleting your
                LabasApp account does <strong>not</strong> automatically cancel an active Google
                Play subscription. If you have an active subscription, manage or cancel it directly
                at{' '}
                <a
                  href="https://play.google.com/store/account/subscriptions"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#059669] hover:text-[#047857] underline"
                >
                  <span>Google Play Subscriptions</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                .
              </p>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500">
          <span>LabasApp &middot; Operated by Esor Technology</span>
          <a
            href="mailto:info@labasapp.com"
            className="font-semibold text-[#059669] hover:text-[#047857] underline"
          >
            info@labasapp.com
          </a>
        </footer>
      </div>
    </div>
  );
}
