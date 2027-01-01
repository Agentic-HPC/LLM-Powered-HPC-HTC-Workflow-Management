"use client";

import { Cpu, ShieldCheck, ArrowRight, CheckCircle2 } from "lucide-react";

const PIPELINE_STEPS = ["Prompt", "Intent", "Plan", "Execute", "Report"];

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#FAF6EE] text-[#262018]">
      {/* User's warm cream & glowing champagne background image */}
      <div
        className="pointer-events-none fixed inset-0 bg-cover bg-center bg-no-repeat scale-[1.03]"
        style={{ backgroundImage: "url('/images/cream-theme-bg.jpg')" }}
        aria-hidden="true"
      />
      {/* Delicate warm ivory wash for uniform soft glow & crisp typography */}
      <div
        className="pointer-events-none fixed inset-0 bg-gradient-to-br from-[#FDFBF7]/55 via-[#FAF6EE]/35 to-[#EDE2CE]/55"
        aria-hidden="true"
      />
      {/* Subtle warm dot grid */}
      <div
        className="pointer-events-none fixed inset-0 opacity-45"
        style={{
          backgroundImage:
            "radial-gradient(rgba(138, 106, 66, 0.22) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
        aria-hidden="true"
      />

      {/* Main container */}
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-7xl flex-col justify-between px-6 py-6 sm:px-10 lg:px-14 lg:py-8">
        {/* Top bar */}
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#8A6A42] to-[#4F3A22] text-[#FAF6EE] shadow-sm shadow-[#4F3A22]/25">
              <Cpu size={18} />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-[15px] font-bold tracking-tight text-[#262018]">
                Agentic HPC
              </span>
              <span className="hidden text-xs font-medium text-[#786955] sm:inline">
                / Command Center
              </span>
            </div>
          </div>

          <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#D3C2A6] bg-[#FFFDF9]/90 px-3 py-1.5 text-[11px] font-semibold text-[#43392C] shadow-sm backdrop-blur-sm">
            <ShieldCheck size={13} className="text-[#8A6A42]" />
            <span>JWT Secured · Real-Time Engine</span>
          </div>
        </header>

        {/* Split-screen hero + floating auth card */}
        <main className="my-auto flex w-full flex-col gap-12 py-10 lg:flex-row lg:items-center lg:justify-between lg:gap-16 lg:py-6">
          {/* LEFT SIDE */}
          <section className="flex w-full flex-col justify-center lg:w-[56%] xl:w-[58%]">
            <div className="mb-5 inline-flex w-fit items-center gap-2 rounded-full border border-[#D8C5A5] bg-[#FFFDF9]/90 px-3 py-1 text-[11px] font-semibold text-[#5B4E3E] shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-[#8A6A42]" />
              LLM-Powered HPC &amp; HTC Workflow Management
            </div>

            <h1 className="max-w-2xl text-4xl font-bold leading-[1.1] tracking-[-0.03em] text-[#262018] sm:text-5xl xl:text-[3.4rem]">
              Turn plain English into{" "}
              <span className="bg-gradient-to-r from-[#8A6A42] via-[#6B5030] to-[#3A2B1A] bg-clip-text text-transparent">
                autonomous compute
              </span>{" "}
              workflows.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#5B4E3E] sm:text-[17px]">
              A calm, high-precision workspace where multi-agent LLM pipelines plan,
              execute, and report across Pandas, MapReduce, and Spark — with live
              cluster observability built right in.
            </p>

            {/* Pipeline flow strip */}
            <div className="mt-8 flex flex-wrap items-center gap-2">
              {PIPELINE_STEPS.map((step, i) => (
                <div key={step} className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D8C5A5] bg-[#FFFDF9]/95 px-3.5 py-1.5 text-xs font-semibold text-[#31291F] shadow-sm">
                    <span className="font-mono text-[10px] font-semibold text-[#8A6A42]">
                      0{i + 1}
                    </span>
                    {step}
                  </span>
                  {i < PIPELINE_STEPS.length - 1 && (
                    <ArrowRight size={13} className="text-[#9E8E76]" />
                  )}
                </div>
              ))}
            </div>

            {/* Stats row */}
            <div className="mt-10 grid max-w-xl grid-cols-3 gap-6 border-t border-[#D8C5A5]/90 pt-7">
              <div>
                <p className="text-2xl font-bold tracking-tight text-[#262018]">5 Agents</p>
                <p className="mt-1 text-xs leading-snug text-[#5B4E3E]">
                  Specialized multi-agent blackboard pipeline
                </p>
              </div>
              <div className="border-l border-[#D8C5A5]/90 pl-6">
                <p className="text-2xl font-bold tracking-tight text-[#262018]">3 Engines</p>
                <p className="mt-1 text-xs leading-snug text-[#5B4E3E]">
                  Pandas, MapReduce &amp; Spark execution models
                </p>
              </div>
              <div className="border-l border-[#D8C5A5]/90 pl-6">
                <p className="text-2xl font-bold tracking-tight text-[#262018]">4 Nodes</p>
                <p className="mt-1 text-xs leading-snug text-[#5B4E3E]">
                  CPU, GPU &amp; hybrid simulated telemetry
                </p>
              </div>
            </div>

            {/* Feature checklist */}
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs font-semibold text-[#43392C]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-[#8A6A42]" />
                Local-first Ollama &amp; OpenAI ready
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-[#8A6A42]" />
                Exact arithmetic, never LLM-guessed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-[#8A6A42]" />
                Real-time workflow analytics
              </span>
            </div>
          </section>

          {/* RIGHT SIDE: Auth Card */}
          <section className="relative flex w-full items-center justify-center lg:w-[40%] xl:w-[38%] lg:justify-end">
            <div
              className="pointer-events-none absolute -inset-4 rounded-[2rem] bg-gradient-to-tr from-[#D8C5A5]/35 via-[#F4EDE0]/40 to-white/40 blur-2xl"
              aria-hidden="true"
            />
            <div className="relative w-full max-w-[420px] rounded-2xl border border-[#E5D9C5] bg-[#FFFDF9]/95 p-7 shadow-[0_24px_55px_-20px_rgba(58,43,26,0.18)] backdrop-blur-md sm:p-8">
              {children}
            </div>
          </section>
        </main>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#D8C5A5]/80 pt-5 text-[11px] font-medium text-[#786955]">
          <span>© 2027 Agentic HPC · HPC/HTC AI Command Center</span>
          <span className="text-[#43392C]">Warm Ivory Workspace</span>
        </footer>
      </div>
    </div>
  );
}
