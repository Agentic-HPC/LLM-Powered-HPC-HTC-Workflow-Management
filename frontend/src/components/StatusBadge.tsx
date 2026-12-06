const STYLES: Record<string, { badge: string; dot: string; ping?: boolean }> = {
  pending: {
    badge: "bg-amber-500/10 text-amber-600 dark:text-amber-300 border-amber-500/25",
    dot: "bg-amber-500",
    ping: true,
  },
  running: {
    badge: "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/30",
    dot: "bg-cyan-500",
    ping: true,
  },
  succeeded: {
    badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    dot: "bg-emerald-500",
  },
  failed: {
    badge: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25",
    dot: "bg-rose-500",
  },
  cancelled: {
    badge: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20",
    dot: "bg-slate-400",
  },
};

export function StatusBadge({ status }: { status: string }) {
  const cfg = STYLES[status] || STYLES.pending;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border capitalize ${cfg.badge}`}
    >
      <span className="relative flex h-2 w-2">
        {cfg.ping && (
          <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${cfg.dot}`} />
        )}
        <span className={`relative inline-flex rounded-full h-2 w-2 ${cfg.dot}`} />
      </span>
      {status}
    </span>
  );
}
