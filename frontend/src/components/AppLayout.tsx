"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search, Menu, X, Activity } from "lucide-react";
import { Sidebar } from "./Sidebar";
import { CommandPalette } from "./CommandPalette";
import { useAuthStore } from "@/store/auth-store";
import { jobsApi, promptsApi } from "@/lib/api";

export function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const token = useAuthStore((s) => s.token);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [llmOnline, setLlmOnline] = useState<boolean | null>(null);
  const [activeJobs, setActiveJobs] = useState(0);

  useEffect(() => {
    if (!token) router.push("/login");
  }, [token, router]);

  useEffect(() => {
    document.documentElement.classList.remove("dark");
    if (typeof window !== "undefined") {
      localStorage.removeItem("hpc_theme");
    }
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
        <header className="sticky top-0 z-30 border-b border-[#E5D9C5] bg-[#FAF6EE]/88 backdrop-blur-md px-4 sm:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 rounded-lg text-[#43392C] hover:bg-[#EFE6D6]"
            >
              <Menu size={18} />
            </button>
            <span className="text-xs font-mono uppercase tracking-wider text-[#786955]">
              workspace / <span className="text-[#262018] font-semibold">{pageTitle}</span>
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setPaletteOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs bg-[#FFFDF9] border border-[#E5D9C5] text-[#5B4E3E] hover:border-[#8A6A42] transition-colors shadow-sm"
            >
              <Search size={13} className="text-[#8A6A42]" />
              <span className="hidden sm:inline">Quick Command</span>
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#F3ECE0] border border-[#E5D9C5] text-[#43392C]">
                Ctrl+K
              </kbd>
            </button>

            <div
              className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border ${
                llmOnline === null
                  ? "bg-[#F3ECE0] border-[#E5D9C5] text-[#5B4E3E]"
                  : llmOnline
                  ? "bg-[#F1F8F3] border-[#B9DEC3] text-[#235347]"
                  : "bg-[#FBF3E4] border-[#E6D0A7] text-[#6B5030]"
              }`}
            >
              <Activity size={13} />
              {llmOnline === null ? "Ollama..." : llmOnline ? "Ollama Ready" : "Ollama Offline"}
            </div>
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
