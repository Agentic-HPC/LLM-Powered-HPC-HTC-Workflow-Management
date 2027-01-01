"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { authApi, type AuthConfig, type ForgotPasswordResponse } from "@/lib/api";
import { useAuthStore } from "@/store/auth-store";
import { AuthShell } from "@/components/AuthShell";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: {
            client_id: string;
            callback: (response: { credential: string }) => void;
            auto_select?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: "outline" | "filled_blue" | "filled_black";
              size?: "large" | "medium" | "small";
              shape?: "rectangular" | "pill" | "circle" | "square";
              width?: number | string;
              text?: "signin_with" | "signup_with" | "continue_with" | "signin";
            }
          ) => void;
        };
      };
    };
  }
}

type ViewMode = "login" | "forgot_email" | "forgot_code" | "forgot_password" | "forgot_done";

function GoogleGlyph() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
  );
}

function getPasswordStrength(pw: string): { label: string; score: number; color: string } {
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { label: "Weak", score: Math.max(score, pw ? 1 : 0), color: "bg-rose-500" };
  if (score === 2) return { label: "Fair", score, color: "bg-amber-500" };
  if (score === 3) return { label: "Good", score, color: "bg-cyan-500" };
  return { label: "Strong", score, color: "bg-emerald-500" };
}

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500/20 transition-all";

export default function LoginPage() {
  const router = useRouter();
  const setAuth = useAuthStore((s) => s.setAuth);

  // Auth mode & config
  const [view, setView] = useState<ViewMode>("login");
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);
  const [gsiReady, setGsiReady] = useState(false);
  const [showGoogleSetup, setShowGoogleSetup] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  // Login state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);

  // Shared status
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Forgot password state
  const [resetEmail, setResetEmail] = useState("");
  const [resetResp, setResetResp] = useState<ForgotPasswordResponse | null>(null);
  const [otpDigits, setOtpDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPw, setShowNewPw] = useState(false);
  const [expiresLeft, setExpiresLeft] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);

  const effectiveGoogleClientId =
    authConfig?.google_client_id || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";
  const googleEnabled = Boolean(authConfig?.google_enabled && effectiveGoogleClientId);

  useEffect(() => {
    let active = true;
    authApi
      .config()
      .then((res) => {
        if (active) setAuthConfig(res.data);
      })
      .catch(() => {
        if (active) {
          setAuthConfig({
            google_enabled: false,
            google_client_id: null,
            smtp_enabled: false,
            reset_expire_minutes: 15,
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (expiresLeft <= 0 && resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setExpiresLeft((s) => (s > 0 ? s - 1 : 0));
      setResendCooldown((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [expiresLeft, resendCooldown]);

  useEffect(() => {
    if (view !== "login" || !googleEnabled || !gsiReady || !googleBtnRef.current || !window.google) {
      return;
    }

    const container = googleBtnRef.current;
    container.innerHTML = "";
    window.google.accounts.id.initialize({
      client_id: effectiveGoogleClientId,
      callback: async ({ credential }) => {
        setError(null);
        setLoading(true);
        try {
          const resp = await authApi.googleLogin(credential);
          setAuth(resp.data.access_token, resp.data.email || "");
          router.push("/dashboard");
        } catch (err: any) {
          setError(err?.response?.data?.detail || "Google sign-in failed");
        } finally {
          setLoading(false);
        }
      },
    });
    window.google.accounts.id.renderButton(container, {
      theme: "outline",
      size: "large",
      shape: "rectangular",
      text: "continue_with",
      width: Math.min(380, container.offsetWidth || 380),
    });
  }, [view, googleEnabled, gsiReady, effectiveGoogleClientId, router, setAuth]);

  function switchView(next: ViewMode) {
    setError(null);
    setNotice(null);
    setShowGoogleSetup(false);
    if (next === "forgot_email" && email) {
      setResetEmail(email);
    }
    setView(next);
  }

  async function onLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const resp = await authApi.login(email.trim(), password);
      setAuth(resp.data.access_token, resp.data.email || email.trim());
      router.push("/dashboard");
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Invalid email or password");
    } finally {
      setLoading(false);
    }
  }

  async function requestResetCode(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const resp = await authApi.forgotPassword(resetEmail.trim());
      setResetResp(resp.data);
      setOtpDigits(["", "", "", "", "", ""]);
      setExpiresLeft(resp.data.expires_in_seconds || 900);
      setResendCooldown(30);
      setView("forgot_code");
      setNotice(resp.data.message);
      setTimeout(() => otpRefs.current[0]?.focus(), 80);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Unable to send reset code");
    } finally {
      setLoading(false);
    }
  }

  function handleOtpChange(idx: number, val: string) {
    const clean = val.replace(/\D/g, "");
    if (!clean) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[idx] = "";
        return next;
      });
      return;
    }
    if (clean.length > 1) {
      const chars = clean.slice(0, 6).split("");
      setOtpDigits((prev) => {
        const next = [...prev];
        chars.forEach((c, i) => {
          if (i < 6) next[i] = c;
        });
        return next;
      });
      otpRefs.current[Math.min(chars.length, 5)]?.focus();
      return;
    }
    setOtpDigits((prev) => {
      const next = [...prev];
      next[idx] = clean;
      return next;
    });
    if (idx < 5) otpRefs.current[idx + 1]?.focus();
  }

  function handleOtpKeyDown(idx: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !otpDigits[idx] && idx > 0) {
      otpRefs.current[idx - 1]?.focus();
    }
  }

  function fillDevCode(code: string) {
    const chars = code.slice(0, 6).split("");
    setOtpDigits([...chars, ...Array(Math.max(0, 6 - chars.length)).fill("")]);
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  }

  async function onVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    const code = otpDigits.join("");
    if (code.length !== 6) {
      setError("Please enter all 6 digits of the verification code.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await authApi.verifyResetCode(resetEmail.trim(), code);
      setView("forgot_password");
      setNotice("Verification code confirmed. Choose your new password.");
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Invalid or expired verification code");
    } finally {
      setLoading(false);
    }
  }

  async function onResetPasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const resp = await authApi.resetPassword({
        email: resetEmail.trim(),
        code: otpDigits.join(""),
        new_password: newPassword,
      });
      setEmail(resp.data.email || resetEmail.trim());
      setPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setNotice(resp.data.message);
      setView("forgot_done");
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Could not reset password");
    } finally {
      setLoading(false);
    }
  }

  const strength = getPasswordStrength(newPassword);

  return (
    <AuthShell>
      {googleEnabled && (
        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onLoad={() => setGsiReady(true)}
          onReady={() => setGsiReady(true)}
        />
      )}

      {/* ---------------- LOGIN VIEW ---------------- */}
      {view === "login" && (
        <form onSubmit={onLoginSubmit} className="space-y-4">
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white shadow-[0_8px_20px_-6px_rgba(6,182,212,0.55)]">
              <Cpu size={20} />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-slate-900">Sign in</h2>
              <p className="text-xs text-slate-500">Enter your credentials to access the workspace</p>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          {notice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
              {notice}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              Work Email
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@organization.com"
              className={inputCls}
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Password
              </label>
              <button
                type="button"
                onClick={() => switchView("forgot_email")}
                className="text-xs font-semibold text-cyan-600 hover:text-cyan-700 hover:underline transition-colors"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <input
                type={showPw ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className={`${inputCls} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? "Hide password" : "Show password"}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 transition-colors"
              >
                {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 via-sky-600 to-indigo-600 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(14,116,144,0.6)] hover:from-cyan-500 hover:to-indigo-500 disabled:opacity-50 transition-all"
          >
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Signing in...
              </>
            ) : (
              <>
                Enter Command Center <ArrowRight size={15} />
              </>
            )}
          </button>

          {/* Divider */}
          <div className="relative py-2">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-[11px] font-medium uppercase tracking-wider">
              <span className="bg-white px-3 text-slate-400">or continue with</span>
            </div>
          </div>

          {/* Real-time Google Login */}
          {googleEnabled ? (
            <div className="flex flex-col items-center">
              <div ref={googleBtnRef} className="flex w-full justify-center min-h-[40px]" />
            </div>
          ) : (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setShowGoogleSetup((v) => !v)}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50 hover:border-slate-400 transition-all"
              >
                <GoogleGlyph />
                Continue with Google
              </button>

              {showGoogleSetup && (
                <div className="rounded-xl border border-cyan-200 bg-cyan-50/80 p-3.5 text-xs text-slate-700 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-cyan-800">
                    <Info size={14} /> Enable Live Google Sign-In
                  </div>
                  <p className="leading-relaxed text-slate-600">
                    Add your Google OAuth 2.0 Web Client ID (authorized origin:{" "}
                    <code className="rounded bg-white px-1 py-0.5 text-cyan-800 border border-cyan-200">
                      http://localhost:3000
                    </code>
                    ) to:
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600">
                    <li>
                      <code className="text-cyan-800 font-medium">backend/.env</code> →{" "}
                      <code className="text-cyan-800 font-medium">GOOGLE_CLIENT_ID</code>
                    </li>
                    <li>
                      <code className="text-cyan-800 font-medium">frontend/.env.local</code> →{" "}
                      <code className="text-cyan-800 font-medium">NEXT_PUBLIC_GOOGLE_CLIENT_ID</code>
                    </li>
                  </ul>
                  <p className="text-[11px] text-slate-500">
                    Restart both servers to activate the live Google Identity button.
                  </p>
                </div>
              )}
            </div>
          )}

          <p className="pt-2 text-center text-xs text-slate-500">
            New to the platform?{" "}
            <Link href="/register" className="font-semibold text-cyan-600 hover:text-cyan-700 hover:underline">
              Create an account
            </Link>
          </p>
        </form>
      )}

      {/* ---------------- FORGOT PASSWORD STEP 1: EMAIL ---------------- */}
      {view === "forgot_email" && (
        <form onSubmit={requestResetCode} className="space-y-4">
          <button
            type="button"
            onClick={() => switchView("login")}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-cyan-700 transition-colors"
          >
            <ArrowLeft size={14} /> Back to sign in
          </button>

          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-200 bg-cyan-50 text-cyan-600">
              <Mail size={19} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">Reset password</h2>
              <p className="text-xs text-slate-500">We&apos;ll send a 6-digit code and reset link</p>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              Registered Email
            </label>
            <input
              type="email"
              required
              autoFocus
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              placeholder="you@organization.com"
              className={inputCls}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(14,116,144,0.55)] hover:from-cyan-500 hover:to-indigo-500 disabled:opacity-50 transition-all"
          >
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Sending code...
              </>
            ) : (
              <>
                Send Reset Code <ArrowRight size={15} />
              </>
            )}
          </button>
        </form>
      )}

      {/* ---------------- FORGOT PASSWORD STEP 2: 6-DIGIT OTP ---------------- */}
      {view === "forgot_code" && (
        <form onSubmit={onVerifyOtp} className="space-y-4">
          <button
            type="button"
            onClick={() => switchView("forgot_email")}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-cyan-700 transition-colors"
          >
            <ArrowLeft size={14} /> Change email
          </button>

          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600">
              <ShieldCheck size={19} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">Enter verification code</h2>
              <p className="text-xs text-slate-500 truncate max-w-[260px]">
                Sent to <span className="font-medium text-slate-700">{resetEmail}</span>
              </p>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          {notice && (
            <div className="rounded-xl border border-cyan-200 bg-cyan-50 px-3.5 py-2.5 text-xs text-cyan-900 leading-relaxed">
              {notice}
            </div>
          )}

          {resetResp?.dev_reset_code && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-amber-800">
                  Local Dev Preview (SMTP not set)
                </span>
                <button
                  type="button"
                  onClick={() => fillDevCode(resetResp.dev_reset_code!)}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-200/70 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-200 transition-colors"
                >
                  <Copy size={12} /> {copiedCode ? "Filled!" : "Auto-fill"}
                </button>
              </div>
              <div className="font-mono text-lg font-bold tracking-[0.28em] text-amber-900">
                {resetResp.dev_reset_code}
              </div>
              {resetResp.dev_reset_url && (
                <Link
                  href={resetResp.dev_reset_url}
                  className="block truncate text-[11px] font-medium text-cyan-700 hover:underline"
                >
                  Or open direct reset link →
                </Link>
              )}
            </div>
          )}

          <div className="flex justify-between gap-2 pt-1">
            {otpDigits.map((digit, i) => (
              <input
                key={i}
                ref={(el) => {
                  otpRefs.current[i] = el;
                }}
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={digit}
                onChange={(e) => handleOtpChange(i, e.target.value)}
                onKeyDown={(e) => handleOtpKeyDown(i, e)}
                aria-label={`Digit ${i + 1}`}
                className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 text-center font-mono text-lg font-bold text-slate-900 focus:border-cyan-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500/25 transition-all"
              />
            ))}
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              Expires in{" "}
              <span className="font-mono font-semibold text-slate-800">
                {formatCountdown(expiresLeft)}
              </span>
            </span>
            <button
              type="button"
              disabled={resendCooldown > 0 || loading}
              onClick={() => requestResetCode()}
              className="font-semibold text-cyan-600 hover:text-cyan-700 disabled:text-slate-400 transition-colors"
            >
              {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend code"}
            </button>
          </div>

          <button
            type="submit"
            disabled={loading || otpDigits.join("").length !== 6}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 py-2.5 text-sm font-semibold text-white hover:from-cyan-500 hover:to-indigo-500 disabled:opacity-50 transition-all"
          >
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Verifying...
              </>
            ) : (
              <>
                Verify Code <ArrowRight size={15} />
              </>
            )}
          </button>
        </form>
      )}

      {/* ---------------- FORGOT PASSWORD STEP 3: NEW PASSWORD ---------------- */}
      {view === "forgot_password" && (
        <form onSubmit={onResetPasswordSubmit} className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-200 bg-cyan-50 text-cyan-600">
              <KeyRound size={19} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">Set new password</h2>
              <p className="text-xs text-slate-500">Choose a strong password (min. 8 characters)</p>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              New Password
            </label>
            <div className="relative">
              <input
                type={showNewPw ? "text" : "password"}
                required
                minLength={8}
                autoFocus
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                className={`${inputCls} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowNewPw((v) => !v)}
                aria-label={showNewPw ? "Hide password" : "Show password"}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
              >
                {showNewPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {newPassword && (
              <div className="mt-2 space-y-1">
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((lvl) => (
                    <div
                      key={lvl}
                      className={`h-1.5 rounded-full transition-colors ${
                        strength.score >= lvl ? strength.color : "bg-slate-200"
                      }`}
                    />
                  ))}
                </div>
                <p className="text-[11px] text-slate-500">
                  Strength: <span className="font-semibold text-slate-800">{strength.label}</span>
                </p>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              Confirm Password
            </label>
            <input
              type={showNewPw ? "text" : "password"}
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your new password"
              className={inputCls}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-emerald-600 py-2.5 text-sm font-semibold text-white hover:from-cyan-500 hover:to-emerald-500 disabled:opacity-50 transition-all"
          >
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Updating password...
              </>
            ) : (
              <>
                Update Password <ArrowRight size={15} />
              </>
            )}
          </button>
        </form>
      )}

      {/* ---------------- FORGOT PASSWORD DONE ---------------- */}
      {view === "forgot_done" && (
        <div className="space-y-4 text-center py-2">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-600">
            <CheckCircle2 size={30} />
          </div>
          <h2 className="text-xl font-bold text-slate-900">Password updated</h2>
          <p className="text-sm text-slate-600">
            {notice || "Your password has been reset. You can now sign in with your new credentials."}
          </p>
          <button
            type="button"
            onClick={() => switchView("login")}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 py-2.5 text-sm font-semibold text-white hover:from-cyan-500 hover:to-indigo-500 transition-all"
          >
            Return to Sign In <ArrowRight size={15} />
          </button>
        </div>
      )}
    </AuthShell>
  );
}
