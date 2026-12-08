import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { auth, googleProvider } from '../lib/firebase';
import { AUTH_SHOWCASE_IMAGE } from '../lib/utils';

type AuthTab = 'login' | 'register' | 'forgot';

export function AuthScreen() {
  const { firebaseUser, isEmailVerified, retryProfileSync, setPendingSignupMeta, pushToast, handleLogout } =
    useApp();
  const [tab, setTab] = useState<AuthTab>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const [checkingVerify, setCheckingVerify] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState('');
  const [showProviderSetupHelp, setShowProviderSetupHelp] = useState(false);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlRef = params.get('ref')?.trim() || '';
      const validUrlRef = /^[a-zA-Z0-9_-]{3,32}$/.test(urlRef) ? urlRef.toUpperCase() : '';
      if (validUrlRef) {
        try {
          sessionStorage.setItem('pw_pending_ref', validUrlRef);
          localStorage.setItem('pw_pending_ref', validUrlRef);
        } catch {
          // Ignore storage errors
        }
      }
      const saved =
        validUrlRef ||
        sessionStorage.getItem('pw_pending_ref') ||
        localStorage.getItem('pw_pending_ref') ||
        '';
      if (saved) {
        setReferralCode(saved.toUpperCase());
        setTab('register');
      }
    } catch {
      // Ignore
    }
  }, []);

  const handleGoogleSignIn = async () => {
    setError('');
    setInfoMessage('');
    setShowProviderSetupHelp(false);
    setLoading(true);
    try {
      let resolvedRef = referralCode.trim().toUpperCase();
      if (!resolvedRef) {
        try {
          const urlRef = new URLSearchParams(window.location.search).get('ref')?.trim() || '';
          resolvedRef = (
            (/^[a-zA-Z0-9_-]{3,32}$/.test(urlRef) ? urlRef : '') ||
            sessionStorage.getItem('pw_pending_ref') ||
            localStorage.getItem('pw_pending_ref') ||
            ''
          ).toUpperCase();
        } catch {
          // Ignore
        }
      }
      setPendingSignupMeta({
        referralCodeInput: resolvedRef,
      });
      await signInWithPopup(auth, googleProvider);
      pushToast('success', 'Signed in with Google', 'Welcome to Facebook Earner.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (msg.includes('unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setError(
          `Domain "${host}" is not yet authorized in Firebase Authentication. Open Firebase Console → Authentication → Settings → Authorized domains → click "Add domain" and add "${host}".`,
        );
      } else if (!msg.includes('popup-closed-by-user')) {
        setError(msg.replace('Firebase: ', ''));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setShowProviderSetupHelp(false);
    setLoading(true);

    try {
      if (tab === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else if (tab === 'register') {
        if (fullName.trim().length < 2) {
          throw new Error('Please enter your full name.');
        }
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        setPendingSignupMeta({
          fullName: fullName.trim(),
          referralCodeInput: referralCode.trim().toUpperCase(),
        });
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: fullName.trim() });
        await sendEmailVerification(cred.user);
        setInfoMessage(
          'Account created! A verification link has been sent to your email address. Please verify your email and click "I Verified — Continue" below.',
        );
      } else {
        await sendPasswordResetEmail(auth, email.trim());
        setInfoMessage(
          'Password reset email sent. Check your inbox (and spam folder) to reset your password.',
        );
      }
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : 'Authentication failed.';
      if (raw.includes('operation-not-allowed')) {
        setShowProviderSetupHelp(true);
        setError(
          'Email/Password sign-in is not yet enabled in your Firebase project. Enable it in Firebase Console → Authentication → Sign-in method → Email/Password → Enable → Save, or use "Sign in with Google" right now.',
        );
      } else if (raw.includes('invalid-credential') || raw.includes('wrong-password')) {
        setError('Invalid email address or password.');
      } else if (raw.includes('email-already-in-use')) {
        setError(
          'This email is already registered with login credentials. Please use Sign In (or Continue with Google) — if your previous account was deleted, signing in will start a brand-new profile.',
        );
      } else {
        setError(raw.replace('Firebase: ', ''));
      }
    } finally {
      setLoading(false);
    }
  };

  // Unverified Email/Password gate
  if (firebaseUser && !isEmailVerified) {
    return (
      <div className="min-h-screen bg-vibrant-canvas flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white/95 backdrop-blur-md border border-indigo-100 rounded-2xl p-8 space-y-5 shadow-xl">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-blue-500 to-fuchsia-600 flex items-center justify-center text-white shadow-md">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">Verify Your Email Address</h1>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              We sent a verification link to{' '}
              <span className="font-semibold text-slate-900">{firebaseUser.email}</span>. Click the
              link in your inbox (or Spam folder) to activate your account and access your workspace.
            </p>
          </div>
          {verifyNotice ? (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 leading-relaxed">
              {verifyNotice}
            </div>
          ) : null}
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              disabled={checkingVerify}
              onClick={async () => {
                setCheckingVerify(true);
                setVerifyNotice('');
                try {
                  const verified = await retryProfileSync();
                  if (!verified) {
                    setVerifyNotice(
                      'Your email is not verified yet. Please click the verification link sent to your inbox (check Spam/Promotions too), then tap "I Verified — Continue" again.',
                    );
                  }
                } catch {
                  setVerifyNotice('Could not verify status right now. Please try again in a moment.');
                } finally {
                  setCheckingVerify(false);
                }
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 hover:brightness-110 disabled:opacity-60 rounded-xl shadow-md transition-all"
            >
              <RefreshCw className={`w-4 h-4 ${checkingVerify ? 'animate-spin' : ''}`} />
              {checkingVerify ? 'Checking...' : 'I Verified — Continue'}
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await sendEmailVerification(firebaseUser);
                  pushToast('success', 'Verification Email Sent', 'Check your inbox and Spam folder.');
                } catch (err) {
                  pushToast(
                    'error',
                    'Could not resend',
                    err instanceof Error ? err.message : 'Please wait a moment.',
                  );
                }
              }}
              className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
            >
              Resend Link
            </button>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 underline"
          >
            Sign out and use another account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-vibrant-canvas grid lg:grid-cols-12 items-stretch">
      {/* Left Animated Colorful Brand Showcase */}
      <div className="hidden lg:flex lg:col-span-6 bg-gradient-to-br from-blue-600 via-fuchsia-600 to-rose-600 animate-gradient-flow text-white flex-col justify-between p-12 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-amber-300/25 blur-3xl animate-float-slow"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-cyan-300/25 blur-3xl animate-float-delayed"
        />

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10"
        >
          <div className="text-2xl font-extrabold tracking-tight text-white">Facebook Earner</div>

          <div className="mt-10 max-w-lg">
            <p className="text-xs font-bold text-amber-200 mb-3">
              Single Work Plan · Unlimited Facebook Page Links · Weekly Payouts
            </p>
            <h1 className="text-4xl font-extrabold tracking-tight text-white leading-[1.12]">
              Vibrant Facebook Page Management &amp; Weekly Earnings
            </h1>
            <p className="text-sm text-white/90 mt-4 leading-relaxed">
              Activate one simple work plan, submit unlimited unique Facebook Page links, track
              per-link approvals in real time, earn weekly salary and affiliate commissions, and
              withdraw directly to your Bank or UPI.
            </p>
          </div>

          <motion.div
            whileHover={{ scale: 1.015 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
            className="mt-8 rounded-2xl overflow-hidden border-2 border-white/30 bg-white/10 aspect-[4/3] max-h-[276px] w-full shadow-2xl"
          >
            <img
              src={AUTH_SHOWCASE_IMAGE}
              alt="Facebook Earner creator workspace"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </motion.div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 grid grid-cols-3 gap-4 pt-7 border-t border-white/25"
        >
          <div className="rounded-xl bg-white/15 backdrop-blur-xs border border-white/20 p-3.5">
            <div className="text-lg font-extrabold font-mono tabular-nums text-white">1 Plan</div>
            <div className="text-xs text-white/85 mt-0.5">Simple One-Time Fee</div>
          </div>
          <div className="rounded-xl bg-white/15 backdrop-blur-xs border border-white/20 p-3.5">
            <div className="text-lg font-extrabold font-mono tabular-nums text-white">Unlimited</div>
            <div className="text-xs text-white/85 mt-0.5">Facebook Page Links</div>
          </div>
          <div className="rounded-xl bg-white/15 backdrop-blur-xs border border-white/20 p-3.5">
            <div className="text-lg font-extrabold font-mono tabular-nums text-white">Weekly</div>
            <div className="text-xs text-white/85 mt-0.5">Bank / UPI Payouts</div>
          </div>
        </motion.div>
      </div>

      {/* Right Authentication Form */}
      <div className="lg:col-span-6 flex items-center justify-center p-4 sm:p-10 pb-safe">
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md bg-white/95 backdrop-blur-md border border-indigo-100 rounded-2xl overflow-hidden shadow-xl"
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 animate-gradient-flow" />

          <div className="p-5 sm:p-8">
            <div className="lg:hidden mb-5">
              <span className="text-2xl font-extrabold tracking-tight bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 bg-clip-text text-transparent">
                Facebook Earner
              </span>
              <p className="text-xs text-slate-500 mt-0.5">
                Facebook Pages Work · Affiliate · Weekly Payouts
              </p>
            </div>

            {/* Animated Segmented Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-indigo-50/90 border border-indigo-100 rounded-xl mb-5 sm:mb-6">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setError('');
                  setInfoMessage('');
                }}
                className={`relative min-h-[42px] py-2.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                  tab === 'login' || tab === 'forgot'
                    ? 'text-white'
                    : 'text-slate-600 hover:text-indigo-700'
                }`}
              >
                {tab === 'login' || tab === 'forgot' ? (
                  <motion.span
                    layoutId="authActiveTab"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-gradient-to-r from-blue-600 via-indigo-600 to-fuchsia-600 shadow-sm"
                  />
                ) : null}
                <span className="relative z-10">Login</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setError('');
                  setInfoMessage('');
                }}
                className={`relative min-h-[42px] py-2.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                  tab === 'register'
                    ? 'text-white'
                    : 'text-slate-600 hover:text-indigo-700'
                }`}
              >
                {tab === 'register' ? (
                  <motion.span
                    layoutId="authActiveTab"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-gradient-to-r from-fuchsia-600 via-pink-600 to-rose-600 shadow-sm"
                  />
                ) : null}
                <span className="relative z-10">Create Account</span>
              </button>
            </div>

            <div className="mb-6">
              <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
                {tab === 'login'
                  ? 'Sign in to your account'
                  : tab === 'register'
                    ? 'Create your creator account'
                    : 'Reset your password'}
              </h2>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                {tab === 'login'
                  ? 'Continue with Google OAuth or your registered email credentials.'
                  : tab === 'register'
                    ? 'Receive your Unique User ID and unlock paid training onboarding.'
                    : 'Enter your registered email address to receive a password reset link.'}
              </p>
            </div>

            {/* Primary Google OAuth Button */}
            {tab !== 'forgot' ? (
              <>
                <motion.button
                  whileHover={{ y: -1, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleSignIn}
                  className="w-full min-h-[48px] flex items-center justify-center gap-3 px-4 py-3 text-sm font-bold text-slate-800 bg-white hover:bg-blue-50/50 border border-indigo-200 hover:border-blue-400 rounded-xl shadow-xs transition-colors disabled:opacity-60"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </motion.button>

                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-2.5 justify-center">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Secure Google OAuth — your password stays private</span>
                </div>

                <div className="relative my-5">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="bg-white px-3 text-slate-400">or continue with email</span>
                  </div>
                </div>
              </>
            ) : null}

            <form onSubmit={handleEmailAuth} className="space-y-4">
              {tab === 'register' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50/60 focus:bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-fuchsia-500/25 focus:border-fuchsia-500 transition-colors"
                  />
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50/60 focus:bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500 transition-colors"
                />
              </div>

              {tab !== 'forgot' ? (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700">Password</label>
                    {tab === 'login' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setTab('forgot');
                          setError('');
                          setInfoMessage('');
                        }}
                        className="text-xs font-semibold text-fuchsia-700 hover:underline"
                      >
                        Forgot Password?
                      </button>
                    ) : null}
                  </div>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50/60 focus:bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500 transition-colors"
                  />
                </div>
              ) : null}

              {tab === 'register' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Referral Code (Optional)
                  </label>
                  <input
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    placeholder="e.g., REF8A9B2C"
                    className="w-full px-3.5 py-2.5 text-sm font-mono uppercase bg-slate-50/60 focus:bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-fuchsia-500/25 focus:border-fuchsia-500 transition-colors"
                  />
                </div>
              ) : null}

              {error ? (
                <div className="flex items-start gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-2">
                    <div>{error}</div>
                    {showProviderSetupHelp ? (
                      <a
                        href="https://console.firebase.google.com/project/tokyo-wharf-08chg/authentication/providers"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-bold text-indigo-700 hover:text-indigo-900 underline"
                      >
                        Open Firebase Sign-in Providers Console →
                      </a>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {infoMessage ? (
                <div className="flex items-start gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMessage}</span>
                </div>
              ) : null}

              <motion.button
                whileHover={{ y: -1, scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-bold text-white bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 hover:brightness-110 disabled:opacity-60 rounded-xl shadow-md transition-all"
              >
                {tab === 'forgot' ? <KeyRound className="w-4 h-4" /> : null}
                <span>
                  {loading
                    ? 'Please wait...'
                    : tab === 'login'
                      ? 'Login'
                      : tab === 'register'
                        ? 'Create Account'
                        : 'Send Reset Link'}
                </span>
                {!loading && tab !== 'forgot' ? <ArrowRight className="w-4 h-4" /> : null}
              </motion.button>

              {tab === 'forgot' ? (
                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    setError('');
                    setInfoMessage('');
                  }}
                  className="w-full text-center text-xs font-semibold text-slate-600 hover:text-indigo-700"
                >
                  Back to Login
                </button>
              ) : null}
            </form>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
