import { FormEvent, useState } from 'react';
import { Gift, Lock, Mail, Phone, ShieldCheck, Smartphone, Wallet } from 'lucide-react';
import { User } from 'firebase/auth';
import { CLUB_DEFAULT_UPI, WELCOME_BONUS_AMOUNT } from '../utils/validation';

interface AuthGateProps {
  firebaseUser: User | null;
  needsAccountSetup: boolean;
  isLegacyPhoneUpgrade: boolean;
  loadingAccount: boolean;
  authError: string | null;
  onGoogleSignIn: () => Promise<void>;
  onSignInCredentials: (identifier: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  onRegisterCredentials: (params: {
    displayName: string;
    phoneInput: string;
    emailInput: string;
    password: string;
    upiInput: string;
    loginType: 'phone' | 'email';
  }) => Promise<{ ok: boolean; error?: string }>;
  onCompleteSetup: (
    displayName: string,
    phone: string,
    upiId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSignOut: () => Promise<void>;
  onForgotPassword?: (identifier: string) => Promise<{ ok: boolean; error?: string; message?: string }>;
}

export function AuthGate({
  firebaseUser,
  needsAccountSetup,
  isLegacyPhoneUpgrade,
  loadingAccount,
  authError,
  onGoogleSignIn,
  onSignInCredentials,
  onRegisterCredentials,
  onCompleteSetup,
  onSignOut,
  onForgotPassword,
}: AuthGateProps) {
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [registerMethod, setRegisterMethod] = useState<'phone' | 'email'>('phone');

  // Login fields
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register / Setup fields
  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [phoneInput, setPhoneInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [upiId, setUpiId] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [forgotNotice, setForgotNotice] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [forgotSubmitting, setForgotSubmitting] = useState(false);

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setForgotNotice(null);
    setSubmitting(true);
    try {
      const res = await onSignInCredentials(loginIdentifier, loginPassword);
      if (!res.ok) {
        setFormError(res.error || 'Could not sign in.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPasswordClick = async () => {
    if (!onForgotPassword) return;
    setForgotNotice(null);
    setFormError(null);
    if (!loginIdentifier.trim()) {
      setForgotNotice({ text: 'Please enter your registered mobile number or email in the box above first.', tone: 'err' });
      return;
    }
    setForgotSubmitting(true);
    try {
      const res = await onForgotPassword(loginIdentifier);
      if (res.ok) {
        setForgotNotice({ text: res.message || 'Password reset link sent to your registered recovery address.', tone: 'ok' });
      } else {
        setForgotNotice({ text: res.error || 'Could not send password reset instructions.', tone: 'err' });
      }
    } finally {
      setForgotSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await onRegisterCredentials({
        displayName,
        phoneInput,
        emailInput,
        password: passwordInput,
        upiInput: upiId,
        loginType: registerMethod,
      });
      if (!res.ok) {
        setFormError(res.error || 'Could not create your account.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await onCompleteSetup(displayName, phoneInput, upiId);
      if (!res.ok) {
        setFormError(res.error || 'Could not complete your account setup.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F5F8] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200/90 shadow-xl overflow-hidden">
        {/* Top Brand Hero */}
        <div className="bg-gradient-to-br from-[#FF6358] via-[#F95959] to-[#D92D2D] text-white p-6 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-display text-2xl font-extrabold tracking-tight">NS CLUB</span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/15 text-[11px] font-bold">
              <Gift className="w-3.5 h-3.5" aria-hidden="true" />
              <span>₹{WELCOME_BONUS_AMOUNT} Welcome Bonus</span>
            </span>
          </div>
          <h1 className="font-display text-xl font-bold leading-snug">
            {needsAccountSetup
              ? isLegacyPhoneUpgrade
                ? 'Link Your Unique Mobile Number'
                : 'Complete Your NS CLUB Account'
              : 'Login or Create Account'}
          </h1>
          <p className="text-xs text-white/90">
            1 account per mobile number or email · No demo accounts · ₹{WELCOME_BONUS_AMOUNT} welcome bonus on registration.
          </p>
        </div>

        <div className="p-6 space-y-4">
          {loadingAccount ? (
            <div className="py-10 text-center space-y-3">
              <div className="w-8 h-8 rounded-full border-3 border-[#F95959] border-t-transparent animate-spin mx-auto" />
              <p className="text-xs font-semibold text-slate-500">Syncing your account with server...</p>
            </div>
          ) : firebaseUser && needsAccountSetup ? (
            <form onSubmit={handleSetupSubmit} className="space-y-3.5">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-bold text-emerald-900">Account Verified</p>
                  <p className="text-emerald-700 font-mono truncate max-w-[210px]">{firebaseUser.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="text-xs font-bold text-emerald-800 underline"
                >
                  Switch
                </button>
              </div>

              <div>
                <label htmlFor="setup-name" className="block text-xs font-semibold text-slate-700 mb-1">
                  Club Username
                </label>
                <input
                  id="setup-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your player name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#F95959]"
                />
              </div>

              <div>
                <label htmlFor="setup-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                  Mobile Number (Required · 1 account per number)
                </label>
                <input
                  id="setup-phone"
                  type="tel"
                  required
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm text-slate-900 focus:outline-none focus:border-[#F95959]"
                />
              </div>

              <div>
                <label htmlFor="setup-upi" className="block text-xs font-semibold text-slate-700 mb-1">
                  Your Personal UPI ID (For withdrawals)
                </label>
                <input
                  id="setup-upi"
                  type="text"
                  maxLength={80}
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="yourname@okaxis / yournumber@fam"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm text-slate-900 focus:outline-none focus:border-[#F95959]"
                />
              </div>

              {(formError || authError) && (
                <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                  {formError || authError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold shadow hover:brightness-105 disabled:opacity-60"
              >
                {submitting
                  ? 'Saving Account...'
                  : isLegacyPhoneUpgrade
                    ? 'Save Mobile Number & Enter Club'
                    : `Create Account & Claim ₹${WELCOME_BONUS_AMOUNT} Bonus`}
              </button>
            </form>
          ) : (
            <>
              {/* Prominent Instant Google Sign-In */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => void onGoogleSignIn()}
                  className="w-full py-3 px-4 rounded-xl bg-slate-900 text-white text-sm font-extrabold shadow-md hover:bg-slate-800 active:scale-[0.99] transition-all flex items-center justify-center gap-2.5"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.3 14.8c-.2-.8-.4-1.6-.4-2.5s.2-1.7.4-2.5L1.6 7C.6 9 0 10.9 0 13s.6 4 1.6 6l3.7-4.2z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.2 0 6-1.1 8-2.9l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5L1.6 17.2C3.5 21.1 7.4 24 12 24z"
                    />
                  </svg>
                  <span>Continue with Google (Instant)</span>
                </button>
              </div>

              <div className="relative py-0.5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-[11px] uppercase">
                  <span className="bg-white px-2.5 text-slate-400 font-semibold">Or Mobile / Email</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setFormError(null);
                  }}
                  className={`py-2 text-xs font-bold rounded-lg transition-colors ${
                    authTab === 'login'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setFormError(null);
                  }}
                  className={`py-2 text-xs font-bold rounded-lg transition-colors ${
                    authTab === 'register'
                      ? 'bg-white text-[#F95959] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {authTab === 'login' ? (
                <form onSubmit={handleLoginSubmit} className="space-y-3">
                  <div>
                    <label htmlFor="login-id" className="block text-xs font-semibold text-slate-700 mb-1">
                      Mobile Number or Email
                    </label>
                    <input
                      id="login-id"
                      type="text"
                      required
                      value={loginIdentifier}
                      onChange={(e) => setLoginIdentifier(e.target.value)}
                      placeholder="10-digit mobile or email@example.com"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#F95959]"
                    />
                  </div>
                  <div>
                    <label htmlFor="login-pw" className="block text-xs font-semibold text-slate-700 mb-1">
                      Password
                    </label>
                    <input
                      id="login-pw"
                      type="password"
                      required
                      minLength={6}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#F95959]"
                    />
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-slate-500">Forgot password?</span>
                      <button
                        type="button"
                        disabled={forgotSubmitting}
                        onClick={handleForgotPasswordClick}
                        className="text-xs font-bold text-[#F95959] hover:underline disabled:opacity-50"
                      >
                        {forgotSubmitting ? 'Sending Reset...' : 'Reset Password'}
                      </button>
                    </div>
                  </div>

                  {(formError || authError) && (
                    <div className="text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 space-y-1.5">
                      <p>{formError || authError}</p>
                      {(formError || authError || '').includes('Email/Password') && (
                        <div className="pt-1 border-t border-rose-200/80 space-y-1 text-[11px] font-medium text-rose-700">
                          <p>
                            Fix: Open{' '}
                            <a
                              href="https://console.firebase.google.com/project/gen-lang-client-0931124049/authentication/providers"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline font-bold text-rose-900"
                            >
                              Firebase Auth Providers
                            </a>{' '}
                            → select <strong>Email/Password</strong> → enable & Save, or tap{' '}
                            <strong>Continue with Google</strong> above.
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {forgotNotice && (
                    <p
                      role="status"
                      className={`text-xs font-semibold px-3.5 py-2.5 rounded-xl border ${
                        forgotNotice.tone === 'ok'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-700'
                      }`}
                    >
                      {forgotNotice.text}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold shadow hover:brightness-105 disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    <Lock className="w-4 h-4" aria-hidden="true" />
                    <span>{submitting ? 'Signing In...' : 'Login to Saved Account'}</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRegisterSubmit} className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setRegisterMethod('phone')}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                        registerMethod === 'phone'
                          ? 'bg-rose-50 border-[#F95959] text-[#F95959]'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Use Mobile Number</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRegisterMethod('email')}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                        registerMethod === 'email'
                          ? 'bg-rose-50 border-[#F95959] text-[#F95959]'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Use Email</span>
                    </button>
                  </div>

                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-semibold text-slate-700 mb-1">
                      Player Name
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={60}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your name"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#F95959]"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                      Mobile Number (1 account per number)
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      required
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 font-mono text-sm text-slate-900 focus:outline-none focus:border-[#F95959]"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700 mb-1">
                      {registerMethod === 'email' ? 'Email Address (Required)' : 'Email Address (Optional)'}
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required={registerMethod === 'email'}
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="player@example.com"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#F95959]"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-pw" className="block text-xs font-semibold text-slate-700 mb-1">
                      Password (Min 6 characters)
                    </label>
                    <input
                      id="reg-pw"
                      type="password"
                      required
                      minLength={6}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="Create a password"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#F95959]"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-upi" className="block text-xs font-semibold text-slate-700 mb-1">
                      Personal UPI ID (Optional · For withdrawals)
                    </label>
                    <input
                      id="reg-upi"
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="yourname@okaxis"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 font-mono text-sm text-slate-900 focus:outline-none focus:border-[#F95959]"
                    />
                  </div>

                  {(formError || authError) && (
                    <div className="text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 space-y-1.5">
                      <p>{formError || authError}</p>
                      {(formError || authError || '').includes('Email/Password') && (
                        <p className="text-[11px] font-medium text-rose-700 border-t border-rose-200/80 pt-1">
                          Open{' '}
                          <a
                            href="https://console.firebase.google.com/project/gen-lang-client-0931124049/authentication/providers"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline font-bold text-rose-900"
                          >
                            Firebase Auth Providers
                          </a>{' '}
                          → enable <strong>Email/Password</strong>, or click{' '}
                          <strong>Continue with Google</strong> at the top.
                        </p>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold shadow hover:brightness-105 disabled:opacity-60"
                  >
                    {submitting
                      ? 'Creating Server Account...'
                      : `Create Account & Claim ₹${WELCOME_BONUS_AMOUNT} Bonus`}
                  </button>
                </form>
              )}

              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5 text-[11px] text-slate-600">
                <p className="flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#F95959] shrink-0" aria-hidden="true" />
                  <span>One account per unique mobile number or email · saved to server.</span>
                </p>
                <p className="flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-[#F95959] shrink-0" aria-hidden="true" />
                  <span>
                    Deposits route to game ({CLUB_DEFAULT_UPI}); withdrawals route to your own personal UPI/bank.
                  </span>
                </p>
                <p className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span>No demo accounts · Real active bets settle even if you close the game.</span>
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
