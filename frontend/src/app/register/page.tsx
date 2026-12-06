"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Cpu, Eye, EyeOff, ArrowRight } from "lucide-react";
import { authApi } from "@/lib/api";

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await authApi.register(email, password, fullName || undefined);
      router.push("/login");
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Registration failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 cmd-grid-bg bg-gradient-to-br from-slate-50 via-cyan-50/40 to-indigo-50/40 text-slate-900">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md bg-white/95 backdrop-blur-md p-8 rounded-2xl border border-slate-200 shadow-xl"
      >
        <div className="flex items-center gap-3 mb-6">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center text-white shadow-glow">
            <Cpu size={20} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Create account</h1>
            <p className="text-xs text-slate-500">HPC/HTC AI Command Center</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 text-sm text-rose-700 bg-rose-50 border border-rose-200 px-3.5 py-2.5 rounded-xl">
            {error}
          </div>
        )}

        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">Full name</label>
        <input
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Lavanya"
          className="input-field mb-4"
        />

        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">Email</label>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="input-field mb-4"
        />

        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">Password</label>
        <div className="relative mb-6">
          <input
            type={showPw ? "text" : "password"}
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters"
            className="input-field pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPw((v) => !v)}
            className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
          >
            {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50 shadow-glow transition-all"
        >
          {loading ? "Creating..." : "Create account"} <ArrowRight size={15} />
        </button>

        <p className="text-xs text-slate-500 mt-5 text-center">
          Already have an account?{" "}
          <Link href="/login" className="text-cyan-600 font-semibold hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </div>
  );
}
