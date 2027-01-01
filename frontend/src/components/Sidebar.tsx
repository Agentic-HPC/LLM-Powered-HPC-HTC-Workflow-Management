"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, Sparkles, Workflow, ListChecks, Database, Server,
  ShieldCheck, LogOut, Cpu,
} from "lucide-react";
import clsx from "clsx";
import { useAuthStore } from "@/store/auth-store";

const links = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/prompt-studio", label: "Prompt Studio", icon: Sparkles },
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
    <aside className="w-64 shrink-0 border-r border-[#E5D9C5] bg-gradient-to-b from-[#F5EFE4] to-[#EFE6D6] h-screen sticky top-0 flex flex-col text-[#262018]">
      <div className="px-5 py-5 border-b border-[#E5D9C5]">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#8A6A42] to-[#4F3A22] flex items-center justify-center text-[#FAF6EE] shadow-sm">
            <Cpu size={18} />
          </div>
          <div>
            <div className="font-bold text-base tracking-tight text-[#262018]">
              HPC/HTC <span className="text-[#8A6A42]">AI</span>
            </div>
            <div className="text-[11px] text-[#786955]">Compute Command Center</div>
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
                  ? "bg-white text-[#262018] border border-[#D3C2A6] shadow-[0_2px_8px_-4px_rgba(38,32,24,0.16)]"
                  : "text-[#5B4E3E] hover:bg-[#EAE0CE]/80 hover:text-[#262018] border border-transparent"
              )}
            >
              <span className="flex items-center gap-3">
                <Icon size={18} className={isActive ? "text-[#8A6A42]" : "text-[#786955]"} />
                {label}
              </span>
              {href === "/jobs" && activeJobsCount > 0 && (
                <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-[#8A6A42] text-[#FAF6EE] animate-pulse">
                  {activeJobsCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="px-3 py-4 border-t border-[#E5D9C5] space-y-2">
        <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-[#FFFDF9]/90 border border-[#E5D9C5]">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-[#8A6A42] to-[#4F3A22] text-[#FAF6EE] text-xs font-bold flex items-center justify-center shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#262018] truncate">{email}</div>
            <div className="text-[10px] text-[#8A6A42]">Session active</div>
          </div>
        </div>
        <button
          onClick={() => {
            logout();
            router.push("/login");
          }}
          className="flex items-center gap-2 px-3 py-2 w-full rounded-xl text-sm text-[#5B4E3E] hover:bg-rose-50 hover:text-rose-700 transition-colors"
        >
          <LogOut size={16} /> Sign out
        </button>
      </div>
    </aside>
  );
}
