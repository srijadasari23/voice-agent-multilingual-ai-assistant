import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { ArrowLeft, Building2, CheckCircle2, Loader2, Lock, Mail, Mic } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { createBusinessAccount } from '../lib/firestoreService';
import type { Language } from '../types/business';
import { LANGUAGE_LABELS } from '../lib/translations';
import { useToast } from '../components/ToastProvider';

interface AuthPageProps {
  mode: 'auth' | 'register-business';
  userEmail?: string;
  userName?: string;
  onBackToLanding: () => void;
  onBusinessCreated: () => void;
}

const BUSINESS_TYPES = [
  'Kirana & Grocery Store',
  'General Retail Shop',
  'Pharmacy & Medical',
  'Textiles & Apparel',
  'Hardware & Electricals',
  'Restaurant & Bakery',
  'Wholesale & Distribution',
  'Services & Repair',
];

export const AuthPage: React.FC<AuthPageProps> = ({
  mode,
  userEmail,
  userName,
  onBackToLanding,
  onBusinessCreated,
}) => {
  const { showToast } = useToast();
  const [authTab, setAuthTab] = useState<'google' | 'email'>('google');
  const [emailMode, setEmailMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Business registration fields
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState(BUSINESS_TYPES[0]);
  const [defaultLanguage, setDefaultLanguage] = useState<Language>('en');
  const [includeDemoData, setIncludeDemoData] = useState(false);
  const [bizLoading, setBizLoading] = useState(false);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in with Google successfully.', 'success');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Sign-in popup was closed. Please try again.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Popup was blocked by your browser. Please allow popups for this site.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!email.trim() || password.length < 6) {
      setAuthError('Please enter a valid email and a password of at least 6 characters.');
      return;
    }
    setAuthLoading(true);
    try {
      if (emailMode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (fullName.trim()) {
          await updateProfile(cred.user, { displayName: fullName.trim() });
        }
        showToast('Account registered. Please verify your email or use Google Sign-In.', 'info');
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        showToast('Signed in successfully.', 'success');
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setAuthError(
          'Email/Password sign-in is not yet enabled in your Firebase Console (Authentication → Sign-in method). Please use Continue with Google above, or enable Email/Password in Firebase Console.'
        );
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setAuthError('Incorrect email or password.');
      } else if (code === 'auth/email-already-in-use') {
        setAuthError('An account with this email already exists. Switch to Sign In.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegisterBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessName.trim()) {
      setAuthError('Please enter your business name.');
      return;
    }
    setAuthError(null);
    setBizLoading(true);
    try {
      await createBusinessAccount({
        name: businessName.trim(),
        businessType,
        defaultLanguage,
        includeDemoData,
      });
      showToast(
        includeDemoData
          ? 'Business registered with sample store records in Firestore.'
          : 'Business account registered with a clean ledger.',
        'success'
      );
      onBusinessCreated();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not create business.');
    } finally {
      setBizLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F2] text-[#292B27] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md">
        <button
          type="button"
          onClick={onBackToLanding}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5C5F58] hover:text-[#292B27] mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Welcome
        </button>

        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-[#315C46] text-[#FAF8F2] flex items-center justify-center shrink-0">
              {mode === 'register-business' ? (
                <Building2 className="w-5 h-5" />
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-[#292B27]">
                {mode === 'register-business'
                  ? 'Register Your Business'
                  : 'Sign In to VOICE AGENT'}
              </h1>
              <p className="text-xs text-[#6F726B]">
                {mode === 'register-business'
                  ? `Signed in as ${userName || userEmail || 'Owner'}`
                  : 'Secure cloud ledger backed by Firebase'}
              </p>
            </div>
          </div>

          {authError && (
            <div className="mb-5 rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 text-xs text-red-900 leading-relaxed">
              {authError}
            </div>
          )}

          {mode === 'auth' ? (
            <>
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#FAF8F2] border border-[#EAE5DA] rounded-xl mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('google');
                    setAuthError(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    authTab === 'google'
                      ? 'bg-white text-[#315C46] shadow-xs'
                      : 'text-[#5C5F58]'
                  }`}
                >
                  Google Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('email');
                    setAuthError(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    authTab === 'email'
                      ? 'bg-white text-[#315C46] shadow-xs'
                      : 'text-[#5C5F58]'
                  }`}
                >
                  Email &amp; Password
                </button>
              </div>

              {authTab === 'google' ? (
                <div className="space-y-4">
                  <p className="text-sm text-[#5C5F58] leading-relaxed">
                    Sign in or create a new VOICE AGENT business account using your verified Google account.
                  </p>
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={handleGoogleSignIn}
                    className="w-full flex items-center justify-center gap-3 px-5 py-3 rounded-xl bg-[#315C46] text-white text-sm font-semibold hover:bg-[#274A38] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {authLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    Continue with Google
                  </button>
                </div>
              ) : (
                <form onSubmit={handleEmailAuth} className="space-y-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#5C5F58]">
                      {emailMode === 'login' ? 'Sign in with email' : 'Register new account'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEmailMode((m) => (m === 'login' ? 'register' : 'login'))
                      }
                      className="text-[#315C46] font-semibold hover:underline cursor-pointer"
                    >
                      {emailMode === 'login' ? 'Create account' : 'Have an account? Sign in'}
                    </button>
                  </div>

                  {emailMode === 'register' && (
                    <div>
                      <label className="block text-xs font-medium text-[#5C5F58] mb-1">
                        Your Name
                      </label>
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g., Srinivas Rao"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-[#5C5F58] mb-1">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#8C8F87] absolute left-3.5 top-3" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@business.in"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#5C5F58] mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#8C8F87] absolute left-3.5 top-3" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#315C46] text-white text-sm font-semibold hover:bg-[#274A38] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                    {emailMode === 'login' ? 'Sign In' : 'Register Account'}
                  </button>
                </form>
              )}
            </>
          ) : (
            <form onSubmit={handleRegisterBusiness} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#5C5F58] mb-1">
                  Business Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g., Sri Sai Kirana & General Store"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5C5F58] mb-1">
                  Business Category
                </label>
                <select
                  value={businessType}
                  onChange={(e) => setBusinessType(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
                >
                  {BUSINESS_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5C5F58] mb-1.5">
                  Preferred Voice Language
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['en', 'te', 'hi'] as Language[]).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setDefaultLanguage(lang)}
                      className={`py-2 px-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                        defaultLanguage === lang
                          ? 'border-[#315C46] bg-[#E6EFE6] text-[#315C46]'
                          : 'border-[#EAE5DA] bg-[#FAF8F2] text-[#5C5F58]'
                      }`}
                    >
                      {LANGUAGE_LABELS[lang].native}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] p-3.5">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDemoData}
                    onChange={(e) => setIncludeDemoData(e.target.checked)}
                    className="mt-0.5 rounded border-[#EAE5DA] accent-[#315C46]"
                  />
                  <div>
                    <p className="text-xs font-semibold text-[#292B27]">
                      Load Sample Business Data (Demo Mode)
                    </p>
                    <p className="text-[11px] text-[#6F726B] mt-0.5">
                      Seeds sample products, customers, and sales directly into Firestore. Leave unchecked to start with a completely empty ledger.
                    </p>
                  </div>
                </label>
              </div>

              <button
                type="submit"
                disabled={bizLoading || !businessName.trim()}
                className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#315C46] text-white text-sm font-semibold hover:bg-[#274A38] transition-colors cursor-pointer disabled:opacity-50"
              >
                {bizLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                Create Business Ledger
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
