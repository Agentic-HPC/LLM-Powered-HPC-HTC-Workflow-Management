"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Database, RefreshCw, Search, Sparkles, FileSpreadsheet } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { datasetsApi, Dataset } from "@/lib/api";

export default function DatasetsPage() {
  const router = useRouter();
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    datasetsApi.list().then((r) => setDatasets(r.data));
  }, []);

  async function rescan() {
    setLoading(true);
    try {
      const resp = await datasetsApi.rescan();
      setDatasets(resp.data);
    } finally {
      setLoading(false);
    }
  }

  const filtered = datasets.filter(
    (d) =>
      d.name.toLowerCase().includes(search.toLowerCase()) ||
      (d.columns || []).some((c) => c.name.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <AppLayout>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <Database size={24} className="text-emerald-500" /> Datasets
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            CSVs indexed from <code className="font-mono text-cyan-500">backend/data/</code>. Click any column badge to analyze it in Prompt Studio.
          </p>
        </div>
        <button
          onClick={rescan}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-cyan-500/50 transition-colors"
        >
          <RefreshCw size={14} className={loading ? "animate-spin text-cyan-500" : "text-cyan-500"} />
          {loading ? "Scanning..." : "Rescan CSVs"}
        </button>
      </div>

      {datasets.length > 0 && (
        <div className="relative mb-5 max-w-md">
          <Search size={15} className="absolute left-3.5 top-3 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter datasets or column names..."
            className="input-field pl-9"
          />
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filtered.map((d) => (
          <div key={d.id} className="glass-card p-5 hover:border-cyan-500/40 transition-all">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                  <FileSpreadsheet size={18} />
                </div>
                <div>
                  <div className="font-semibold text-base text-slate-900 dark:text-white">{d.name}</div>
                  <div className="text-xs text-slate-400 font-mono">{d.file_path}</div>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                {d.row_count.toLocaleString()} rows
              </span>
            </div>

            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Columns ({(d.columns || []).length}) &mdash; click to query
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(d.columns || []).map((c) => (
                <button
                  key={c.name}
                  onClick={() =>
                    router.push(
                      `/prompt-studio?prompt=${encodeURIComponent(`Analyze ${c.name} in ${d.name} dataset`)}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 text-xs bg-slate-100 dark:bg-slate-950/70 hover:bg-cyan-500/15 hover:text-cyan-600 dark:hover:text-cyan-300 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/40 px-2.5 py-1 rounded-lg transition-colors"
                >
                  <Sparkles size={11} className="text-cyan-500" />
                  <span className="font-medium">{c.name}</span>
                  <span className="text-[10px] font-mono text-slate-400">{c.dtype}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="glass-card p-8 col-span-full text-center text-sm text-slate-400">
            No datasets registered yet. Click Rescan CSVs above.
          </div>
        )}
      </div>
    </AppLayout>
  );
}
