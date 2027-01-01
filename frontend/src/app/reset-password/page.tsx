"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { authApi } from "@/lib/api";
import { AuthShell } from "@/components/AuthShell";

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500/20 transition-all";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) {
      setError("Missing reset token. Request a new password reset link from the login page.");
      return;
    }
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
      await authApi.resetPassword({ token, new_password: newPassword });
      setDone(true);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Invalid or expired reset link");
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-4 text-center py-2">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-600">
          <CheckCircle2 size={30} />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Password updated</h2>
        <p className="text-sm text-slate-600">
          Your password has been securely updated. You can now sign in.
        </p>
        <Link
          href="/login"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 py-2.5 text-sm font-semibold text-white hover:from-cyan-500 hover:to-indigo-500 transition-all"
        >
          Go to Sign In <ArrowRight size={15} />
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-200 bg-cyan-50 text-cyan-600">
          <KeyRound size={19} />
        </div>
        <div>
          <h2 className="text-xl font-bold text-slate-900">Set new password</h2>
          <p className="text-xs text-slate-500">Complete your password reset request</p>
        </div>
      </div>

      {!token && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          No reset token detected in this link. Return to{" "}
          <Link href="/login" className="underline font-semibold text-cyan-700">
            Sign in
          </Link>{" "}
          and click <strong>Forgot password?</strong> to generate a new link.
        </div>
      )}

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
            type={showPw ? "text" : "password"}
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Minimum 8 characters"
            className={`${inputCls} pr-10`}
          />
          <button
            type="button"
            onClick={() => setShowPw((v) => !v)}
            className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
          >
            {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>

      <div>
        <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
          Confirm Password
        </label>
        <input
          type={showPw ? "text" : "password"}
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
        disabled={loading || !token}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(14,116,144,0.55)] hover:from-cyan-500 hover:to-indigo-500 disabled:opacity-50 transition-all"
      >
        {loading ? (
          <>
            <Loader2 size={16} className="animate-spin" /> Updating...
          </>
        ) : (
          <>
            Reset Password <ArrowRight size={15} />
          </>
        )}
      </button>

      <p className="pt-1 text-center text-xs text-slate-500">
        <Link href="/login" className="text-cyan-600 hover:underline font-semibold">
          Back to Sign in
        </Link>
      </p>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthShell>
      <Suspense fallback={<div className="py-8 text-center text-sm text-slate-500">Loading...</div>}>
        <ResetPasswordForm />
      </Suspense>
    </AuthShell>
  );
}
