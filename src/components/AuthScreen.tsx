import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Eye,
  EyeOff,
  Headphones,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { AnimatedGlobeBackground } from './AnimatedGlobeBackground';
import { MarketplaceCards } from './MarketplaceCards';
import { VarkyroLogo } from './VarkyroLogo';
import { api, ApiError, AuthUser, setAuthToken } from '../lib/api';
import {
  signInWithGooglePopup,
  signInWithMicrosoftPopup,
  syncFirestoreUserRecords,
} from '../lib/firebase';

interface AuthScreenProps {
  initialMode?: 'login' | 'register';
  defaultRole?: 'buyer' | 'seller' | 'both';
  onAuthenticated: (user: AuthUser, nextRoute?: 'buyer' | 'seller' | 'home') => void;
  onExploreMarketplace: (type: 'software' | 'ai_model' | 'data') => void;
  onOpenReadiness?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialMode = 'login',
  defaultRole = 'both',
  onAuthenticated,
  onExploreMarketplace,
  onOpenReadiness,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [portalRole, setPortalRole] = useState<'buyer' | 'seller' | 'both'>(defaultRole);
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showReadinessLink, setShowReadinessLink] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const cleanupOAuthRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupOAuthRef.current?.();
    };
  }, []);

  const nextRouteForRole = (): 'buyer' | 'seller' | 'home' =>
    portalRole === 'seller' ? 'seller' : portalRole === 'buyer' ? 'buyer' : 'home';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setShowReadinessLink(false);
    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await api.register({
          email,
          password,
          displayName,
          mobileNumber: mobileNumber || undefined,
          role: portalRole,
        });
        setAuthToken(res.token);
        onAuthenticated(res.user, nextRouteForRole());
      } else {
        const res = await api.login({ email, password });
        setAuthToken(res.token);
        onAuthenticated(res.user, nextRouteForRole());
      }
    } catch (err) {
      if (err instanceof ApiError && err.isSetupRequired) {
        setShowReadinessLink(true);
        setErrorMsg(
          `${err.message} Email/password storage uses Supabase PostgreSQL. You can also try the isolated Demo Login below.`
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const completeFirebaseOAuth = async (
    signInFn: typeof signInWithGooglePopup,
    providerLabel: 'Google' | 'Microsoft'
  ) => {
    try {
      const cred = await signInFn();
      const idToken = await cred.user.getIdToken();
      setAuthToken(idToken);

      await syncFirestoreUserRecords({
        uid: cred.user.uid,
        displayName: cred.user.displayName || cred.user.email?.split('@')[0] || 'VARKYRO User',
        email: cred.user.email || '',
        emailVerified: cred.user.emailVerified,
        activePortalRole: portalRole,
      });

      const synced = await api.syncFirebaseSession(idToken, portalRole);
      onAuthenticated(synced.user, nextRouteForRole());
    } catch (err) {
      const msg = err instanceof Error ? err.message : `${providerLabel} sign-in failed.`;
      if (
        msg.includes('auth/operation-not-allowed') ||
        msg.includes('auth/unauthorized-domain') ||
        msg.includes('auth/popup-blocked')
      ) {
        setShowReadinessLink(true);
        setErrorMsg(
          `Setup Required — Configure ${providerLabel} OAuth client credentials & redirect URIs (see Setup Status) or enable ${providerLabel} in Firebase Authentication Console.`
        );
      } else if (msg.includes('auth/popup-closed-by-user')) {
        setErrorMsg(`${providerLabel} sign-in popup was closed before finishing.`);
      } else {
        setErrorMsg(msg);
      }
    }
  };

  const handleOAuthLogin = async (provider: 'google' | 'microsoft') => {
    const providerLabel = provider === 'google' ? 'Google' : 'Microsoft';
    setErrorMsg(null);
    setInfoMsg(null);
    setShowReadinessLink(false);
    setLoading(true);
    cleanupOAuthRef.current?.();

    try {
      const oauthRes = await api.getOAuthUrl(provider, portalRole);
      const popup = window.open(
        oauthRes.url,
        `varkyro_${provider}_oauth`,
        'width=560,height=680,menubar=no,toolbar=no,status=no'
      );

      if (!popup) {
        setErrorMsg(
          `Popup blocked by browser. Allow popups for this site to complete ${providerLabel} Sign-In.`
        );
        setLoading(false);
        return;
      }

      let settled = false;
      const cleanup = () => {
        window.removeEventListener('message', onMessage);
        window.clearInterval(pollTimer);
        cleanupOAuthRef.current = null;
      };

      const onMessage = (event: MessageEvent) => {
        const trustedOrigin =
          event.origin === window.location.origin ||
          event.origin.endsWith('.run.app') ||
          event.origin.includes('localhost');
        if (!trustedOrigin || !event.data || typeof event.data !== 'object') return;
        const payload = event.data as Record<string, unknown>;
        if (payload.type === 'VARKYRO_OAUTH_SUCCESS' && typeof payload.token === 'string') {
          settled = true;
          cleanup();
          setAuthToken(payload.token);
          setLoading(false);
          onAuthenticated(payload.user as AuthUser, nextRouteForRole());
        } else if (payload.type === 'VARKYRO_OAUTH_ERROR') {
          settled = true;
          cleanup();
          setShowReadinessLink(true);
          setErrorMsg(String(payload.error || `${providerLabel} sign-in failed.`));
          setLoading(false);
        }
      };

      const pollTimer = window.setInterval(() => {
        if (popup.closed && !settled) {
          cleanup();
          setLoading(false);
        }
      }, 500);

      cleanupOAuthRef.current = cleanup;
      window.addEventListener('message', onMessage);
      return;
    } catch (err) {
      if (err instanceof ApiError && err.isSetupRequired) {
        await completeFirebaseOAuth(
          provider === 'google' ? signInWithGooglePopup : signInWithMicrosoftPopup,
          providerLabel
        );
      } else {
        setShowReadinessLink(true);
        setErrorMsg(err instanceof Error ? err.message : `${providerLabel} OAuth unavailable.`);
      }
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setShowReadinessLink(false);
    setDemoLoading(true);
    try {
      const res = await api.startDemoSession();
      setAuthToken(res.token);
      onAuthenticated(res.user, 'buyer');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start Demo Workspace.');
    } finally {
      setDemoLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Enter your registered email address in the Email Address field first.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.forgotPassword(email.trim());
      setInfoMsg(res.message);
    } catch (err) {
      if (err instanceof ApiError && err.isSetupRequired) {
        setShowReadinessLink(true);
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to send recovery email.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="relative min-h-[calc(100vh-4rem)] bg-[#040B1E] text-white overflow-hidden">
      {/* Existing Corner Earth Smooth Rotation Background */}
      <AnimatedGlobeBackground />

      <div className="relative z-10 max-w-[1440px] mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        {/* Left Hero Column (Approved Login Screen Layout) */}
        <div className="lg:col-span-7 space-y-8">
          <div className="space-y-4">
            <VarkyroLogo variant="light" showTagline={true} size="lg" />
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.12] text-balance pt-2">
              One Platform.{' '}
              <span className="bg-gradient-to-r from-sky-400 via-blue-400 to-violet-400 bg-clip-text text-transparent">
                Limitless Opportunities.
              </span>
            </h1>
            <p className="text-slate-200 text-base sm:text-lg max-w-xl leading-relaxed">
              Buy, Sell and Trade Software, AI Models &amp; Data with complete Verification,
              Security and Trust.
            </p>
          </div>

          {/* 3 Polished Marketplace Identity Cards (Blue, Purple, Green) */}
          <MarketplaceCards compact onSelectMarketplace={onExploreMarketplace} />

          {/* Approved Trust Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-white/15">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-sky-400 shrink-0" />
              <span className="text-xs font-medium text-slate-200">Verified Products</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Lock className="w-5 h-5 text-sky-400 shrink-0" />
              <span className="text-xs font-medium text-slate-200">Secure Payments</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Award className="w-5 h-5 text-sky-400 shrink-0" />
              <span className="text-xs font-medium text-slate-200">Official Certificates</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Headphones className="w-5 h-5 text-sky-400 shrink-0" />
              <span className="text-xs font-medium text-slate-200">24/7 Support</span>
            </div>
          </div>

          <div className="inline-flex items-center gap-3 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600/35 to-violet-600/25 border border-sky-400/25 text-xs sm:text-sm font-semibold tracking-wide text-sky-100">
            <span>Build</span>
            <span aria-hidden="true">·</span>
            <span>Trade</span>
            <span aria-hidden="true">·</span>
            <span>Grow Together</span>
          </div>
        </div>

        {/* Right Elevated White Login / Register Card + Isolated Demo Login Card */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200/80 p-7 sm:p-9 max-w-md mx-auto">
            <div className="flex flex-col items-center text-center mb-6">
              <VarkyroLogo variant="dark" showTagline={true} size="md" />
              <h2 className="font-display text-2xl font-bold text-slate-900 mt-5">
                {mode === 'login' ? 'Welcome Back!' : 'Create Your Account'}
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                {mode === 'login'
                  ? 'Login to your account'
                  : 'One verified account works for both Buying & Selling'}
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 leading-relaxed space-y-1.5"
              >
                <p>{errorMsg}</p>
                {showReadinessLink && onOpenReadiness && (
                  <button
                    type="button"
                    onClick={onOpenReadiness}
                    className="font-semibold text-blue-700 underline hover:text-blue-900"
                  >
                    Open Setup Status &amp; OAuth Redirect URIs →
                  </button>
                )}
              </div>
            )}

            {infoMsg && (
              <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-800 leading-relaxed">
                {infoMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name / Organization
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="e.g. Aarav Tech Labs"
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Mobile Number (Optional for seller KYC)
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        value={mobileNumber}
                        onChange={(e) => setMobileNumber(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email Address"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password (min. 8 characters)"
                    className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Buyer / Seller Workflow Choice
                </label>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
                  {(['buyer', 'seller', 'both'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setPortalRole(r)}
                      className={`py-1.5 text-xs font-semibold rounded-md transition-colors capitalize ${
                        portalRole === r
                          ? 'bg-white text-blue-700 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {r === 'buyer' ? 'Buy' : r === 'seller' ? 'Sell' : 'Buy & Sell'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-2 text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  Remember Me
                </label>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  disabled={loading}
                  className="text-blue-600 font-medium hover:underline disabled:opacity-60"
                >
                  Forgot Password?
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg font-semibold text-sm text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 transition-all shadow-md disabled:opacity-60"
              >
                {loading
                  ? 'Verifying...'
                  : mode === 'login'
                    ? 'Login'
                    : 'Create Verified Account'}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
              <div className="h-px flex-1 bg-slate-200" />
              <span>OR</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={loading || demoLoading}
                onClick={() => void handleOAuthLogin('google')}
                className="w-full py-2.5 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                Continue with Google
              </button>

              <button
                type="button"
                disabled={loading || demoLoading}
                onClick={() => void handleOAuthLogin('microsoft')}
                className="w-full py-2.5 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
              >
                <svg className="w-4 h-4" viewBox="0 0 21 21" aria-hidden="true">
                  <rect x="1" y="1" width="9" height="9" fill="#F25022" />
                  <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
                  <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
                  <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
                </svg>
                Continue with Microsoft
              </button>
            </div>

            <p className="mt-5 text-center text-xs text-slate-600">
              {mode === 'login' ? (
                <>
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setErrorMsg(null);
                      setInfoMsg(null);
                      setShowReadinessLink(false);
                    }}
                    className="text-blue-600 font-semibold hover:underline"
                  >
                    Register Now
                  </button>
                </>
              ) : (
                <>
                  Already have a VARKYRO account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setErrorMsg(null);
                      setInfoMsg(null);
                      setShowReadinessLink(false);
                    }}
                    className="text-blue-600 font-semibold hover:underline"
                  >
                    Login Here
                  </button>
                </>
              )}
            </p>
          </div>

          {/* Clearly Separated Isolated Demo Login Card */}
          <div className="bg-[#0B1736]/90 backdrop-blur-md text-white rounded-2xl border border-sky-400/30 p-5 max-w-md mx-auto shadow-xl space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-300 uppercase tracking-wider">
                  <Sparkles className="w-3.5 h-3.5" /> Demo Workspace (Isolated Sandbox)
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Preview Buyer &amp; Seller workflows with sample-only data. Real user accounts,
                  seller files, Razorpay charges, and official certificates remain disabled.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={loading || demoLoading}
              onClick={() => void handleDemoLogin()}
              className="w-full py-2.5 px-4 rounded-xl border border-sky-400/50 bg-sky-500/20 hover:bg-sky-500/30 text-sky-100 text-xs font-semibold transition-colors disabled:opacity-60"
            >
              {demoLoading ? 'Launching Sandbox...' : 'Demo Login — Explore Safe Demo Workspace'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
