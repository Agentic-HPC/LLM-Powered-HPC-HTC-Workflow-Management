"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, Sparkles, MessageSquare, Workflow, ListChecks, Database, Server,
  ShieldCheck, LogOut, Terminal, Cpu,
} from "lucide-react";
import clsx from "clsx";
import { useAuthStore } from "@/store/auth-store";

const links = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/prompt-studio", label: "Prompt Studio", icon: Sparkles },
  { href: "/chat", label: "AI Chat", icon: MessageSquare },
  { href: "/hpc-schedulers", label: "HPC Schedulers", icon: Terminal },
  { href: "/workflows", label: "Workflows", icon: Workflow },
  { href: "/jobs", label: "Jobs", icon: ListChecks },
  { href: "/datasets", label: "Datasets", icon: Database },
  { href: "/cluster", label: "Cluster", icon: Server },
  { href: "/admin", label: "Admin", icon: ShieldCheck },
];

export function Sidebar({
  activeJobsCount = 0,
  onNavigate,
}: {
  activeJobsCount?: number;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const logout = useAuthStore((s) => s.logout);
  const email = useAuthStore((s) => s.email);

  const initials = (email || "U").slice(0, 2).toUpperCase();

  return (
    <aside className="w-64 shrink-0 border-r border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/95 h-screen sticky top-0 flex flex-col">
      <div className="px-5 py-5 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center text-white shadow-glow">
            <Cpu size={18} />
          </div>
          <div>
            <div className="font-bold text-base tracking-tight text-slate-900 dark:text-white">
              HPC/HTC <span className="text-cyan-500">AI</span>
            </div>
            <div className="text-[11px] text-slate-400">Compute Command Center</div>
          </div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {links.map(({ href, label, icon: Icon }) => {
          const isActive = pathname === href || (href !== "/dashboard" && pathname.startsWith(href + "/"));
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              className={clsx(
                "flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all",
                isActive
                  ? "bg-gradient-to-r from-cyan-500/15 to-indigo-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25 shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent"
              )}
            >
              <span className="flex items-center gap-3">
                <Icon size={18} className={isActive ? "text-cyan-500" : ""} />
                {label}
              </span>
              {href === "/jobs" && activeJobsCount > 0 && (
                <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 animate-pulse">
                  {activeJobsCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="px-3 py-4 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2">
        <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/60">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 text-white text-xs font-bold flex items-center justify-center shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">{email}</div>
            <div className="text-[10px] text-emerald-600 dark:text-emerald-400">Session active</div>
          </div>
        </div>
        <button
          onClick={() => {
            logout();
            router.push("/login");
          }}
          className="flex items-center gap-2 px-3 py-2 w-full rounded-xl text-sm text-slate-600 dark:text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
        >
          <LogOut size={16} /> Sign out
        </button>
      </div>
    </aside>
  );
}
