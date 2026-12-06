"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Sun, Moon, Search, Menu, X, Activity } from "lucide-react";
import { Sidebar } from "./Sidebar";
import { CommandPalette } from "./CommandPalette";
import { useAuthStore } from "@/store/auth-store";
import { jobsApi, promptsApi } from "@/lib/api";

export function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const token = useAuthStore((s) => s.token);
  const [dark, setDark] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [llmOnline, setLlmOnline] = useState<boolean | null>(null);
  const [activeJobs, setActiveJobs] = useState(0);

  useEffect(() => {
    if (!token) router.push("/login");
  }, [token, router]);

  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("hpc_theme") : null;
    const isDark = saved ? saved === "dark" : true;
    setDark(isDark);
    document.documentElement.classList.toggle("dark", isDark);
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!token) return;
    promptsApi.llmHealth().then((r) => setLlmOnline(!!r.data.reachable)).catch(() => setLlmOnline(false));
    const checkJobs = () => {
      jobsApi
        .list()
        .then((r) => setActiveJobs(r.data.filter((j) => j.status === "running" || j.status === "pending").length))
        .catch(() => {});
    };
    checkJobs();
    const timer = setInterval(checkJobs, 6000);
    return () => clearInterval(timer);
  }, [token]);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("hpc_theme", next ? "dark" : "light");
  }

  if (!token) return null;

  const pageTitle = pathname.replace("/", "").split("/")[0]?.replace("-", " ") || "dashboard";

  return (
    <div className="flex min-h-screen cmd-grid-bg">
      <div className="hidden md:block">
        <Sidebar activeJobsCount={activeJobs} />
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
          <div className="relative z-50">
            <Sidebar activeJobsCount={activeJobs} onNavigate={() => setMobileOpen(false)} />
          </div>
          <button
            onClick={() => setMobileOpen(false)}
            className="relative z-50 m-3 h-9 w-9 rounded-full bg-slate-900 text-white flex items-center justify-center"
          >
            <X size={18} />
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-950/80 backdrop-blur-md px-4 sm:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu size={18} />
            </button>
            <span className="text-xs font-mono uppercase tracking-wider text-slate-400">
              workspace / <span className="text-slate-700 dark:text-slate-200 font-semibold">{pageTitle}</span>
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setPaletteOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:border-cyan-500/50 transition-colors"
            >
              <Search size={13} className="text-cyan-500" />
              <span className="hidden sm:inline">Quick Command</span>
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                Ctrl+K
              </kbd>
            </button>

            <div
              className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border ${
                llmOnline === null
                  ? "bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500"
                  : llmOnline
                  ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300"
                  : "bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300"
              }`}
            >
              <Activity size={13} />
              {llmOnline === null ? "Ollama..." : llmOnline ? "Ollama Ready" : "Ollama Offline"}
            </div>

            <button
              onClick={toggleTheme}
              title={dark ? "Switch to light mode" : "Switch to dark command mode"}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-cyan-500/50 transition-colors"
            >
              {dark ? <Sun size={15} className="text-amber-400" /> : <Moon size={15} className="text-indigo-500" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
