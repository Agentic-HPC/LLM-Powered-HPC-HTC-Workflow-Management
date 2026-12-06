"use client";

import { useEffect, useState } from "react";
import { ShieldCheck, Users } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { adminApi, User } from "@/lib/api";

export default function AdminPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    adminApi.users().then((r) => setUsers(r.data)).catch(() => setError("Admin access required"));
    adminApi.stats().then((r) => setStats(r.data)).catch(() => {});
  }, []);

  return (
    <AppLayout>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
          <ShieldCheck size={24} className="text-cyan-500" /> Admin Control
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Platform-wide metrics and registered user accounts.</p>
      </div>

      {error && (
        <div className="mb-6 text-sm text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 px-4 py-3 rounded-xl">
          {error}
        </div>
      )}

      {stats && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          {Object.entries(stats).map(([k, v]) => (
            <div key={k} className="glass-card p-5">
              <div className="text-3xl font-bold font-mono text-slate-900 dark:text-white">{v}</div>
              <div className="text-xs text-slate-400 capitalize mt-1">{k.replace(/_/g, " ")}</div>
            </div>
          ))}
        </div>
      )}

      <div className="glass-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200/70 dark:border-slate-800 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <Users size={14} className="text-cyan-500" /> Registered Accounts ({users.length})
        </div>
        <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
          {users.map((u) => (
            <div key={u.id} className="px-5 py-3.5 flex items-center justify-between text-sm">
              <div>
                <div className="font-medium text-slate-900 dark:text-white">{u.full_name || u.email}</div>
                <div className="text-xs text-slate-400">{u.email}</div>
              </div>
              {u.is_admin && (
                <span className="text-xs bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30 px-2.5 py-0.5 rounded-full font-medium">
                  admin
                </span>
              )}
            </div>
          ))}
          {users.length === 0 && !error && (
            <div className="p-6 text-sm text-slate-400 text-center">No users found.</div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
