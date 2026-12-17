import type { JobDetail } from "@/lib/api";

export interface HeatmapChart {
  kind: "heatmap";
  columns: string[];
  matrix: Record<string, Record<string, number>>;
  barRows: { pair: string; correlation: number }[];
  tableRows: Record<string, any>[];
}

export interface SummaryChart {
  kind: "summary";
  rows: { column: string; mean: number; min: number; max: number; count: number }[];
  barLabelKey: string;
  barValueKey: string;
  barRows: Record<string, any>[];
  tableRows: Record<string, any>[];
  rowCount?: number;
}

export interface SeriesChart {
  kind: "bar" | "line";
  rows: Record<string, any>[];
  labelKey: string;
  valueKey: string;
  seriesKeys: string[];
  tableRows: Record<string, any>[];
}

export type NormalizedJobChart = SeriesChart | HeatmapChart | SummaryChart;

function toNumeric(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Number(n.toFixed(3)) : 0;
}

export function normalizeJobChart(result?: JobDetail["result"] | null): NormalizedJobChart | null {
  if (!result) return null;

  const rawChart = result.chart_data;
  const rawType = rawChart?.type;
  const rawData = rawChart?.data ?? result.metrics;
  if (!rawData) return null;

  // 1. Standard Bar / Line array datasets (groupby_aggregate, time_series)
  if ((rawType === "bar" || rawType === "line" || Array.isArray(rawData)) && Array.isArray(rawData) && rawData.length > 0) {
    const keys = Object.keys(rawData[0] || {});
    if (keys.length >= 2) {
      const numericKeys = keys.slice(1).filter((k) => {
        const sample = rawData.find((r) => r[k] !== null && r[k] !== undefined)?.[k];
        return typeof sample === "number";
      });
      const seriesKeys = numericKeys.length > 0 ? numericKeys : [keys[1]];
      return {
        kind: rawType === "line" ? "line" : "bar",
        rows: rawData,
        labelKey: keys[0],
        valueKey: seriesKeys[0],
        seriesKeys: rawType === "line" ? seriesKeys : [seriesKeys[0]],
        tableRows: rawData,
      };
    }
  }

  // 2. Correlation Matrix Heatmap ({ colA: { colA: 1.0, colB: 0.4 }, ... })
  if (rawType === "heatmap" && rawData && typeof rawData === "object" && !Array.isArray(rawData)) {
    const columns = Object.keys(rawData);
    if (columns.length > 0) {
      const matrix: Record<string, Record<string, number>> = {};
      const tableRows: Record<string, any>[] = [];
      const barRows: { pair: string; correlation: number }[] = [];

      for (let i = 0; i < columns.length; i++) {
        const rowCol = columns[i];
        const rowObj = (rawData as Record<string, Record<string, any>>)[rowCol] || {};
        matrix[rowCol] = {};
        const tableRow: Record<string, any> = { feature: rowCol };

        for (let j = 0; j < columns.length; j++) {
          const colName = columns[j];
          const val = toNumeric(rowObj[colName]);
          matrix[rowCol][colName] = val;
          tableRow[colName] = val;
          if (j > i) {
            barRows.push({ pair: `${rowCol} vs ${colName}`, correlation: val });
          }
        }
        tableRows.push(tableRow);
      }

      if (barRows.length === 0) {
        barRows.push({ pair: `${columns[0]} vs ${columns[0]}`, correlation: matrix[columns[0]][columns[0]] ?? 1 });
      }

      return { kind: "heatmap", columns, matrix, barRows, tableRows };
    }
  }

  // 3. Summary / Describe DataFrame / MapReduce Summary dictionary
  if (rawData && typeof rawData === "object" && !Array.isArray(rawData)) {
    const dataObj = rawData as Record<string, any>;
    const numericMap: Record<string, Record<string, any>> =
      dataObj.numeric_summary && typeof dataObj.numeric_summary === "object"
        ? dataObj.numeric_summary
        : Object.fromEntries(
            Object.entries(dataObj).filter(
              ([, v]) => v && typeof v === "object" && !Array.isArray(v) && ("mean" in v || "max" in v || "min" in v || "count" in v)
            )
          );

    const numericCols = Object.keys(numericMap);
    if (numericCols.length > 0) {
      const rows = numericCols.map((col) => {
        const stats = numericMap[col] || {};
        return {
          column: col,
          mean: toNumeric(stats.mean ?? stats["50%"] ?? 0),
          min: toNumeric(stats.min ?? 0),
          max: toNumeric(stats.max ?? 0),
          count: Math.round(Number(stats.count ?? dataObj.row_count ?? 0)) || 0,
        };
      });

      const tableRows = numericCols.map((col) => {
        const stats = numericMap[col] || {};
        return {
          column: col,
          count: stats.count ?? dataObj.row_count ?? "-",
          mean: stats.mean ?? "-",
          std: stats.std ?? "-",
          min: stats.min ?? "-",
          median: stats["50%"] ?? "-",
          max: stats.max ?? "-",
        };
      });

      return {
        kind: "summary",
        rows,
        barLabelKey: "column",
        barValueKey: "mean",
        barRows: rows.map((r) => ({ column: r.column, mean: r.mean })),
        tableRows,
        rowCount: typeof dataObj.row_count === "number" ? dataObj.row_count : undefined,
      };
    }

    // Fallback: null_counts or generic flat numeric key-value dict
    const fallbackEntries =
      dataObj.null_counts && typeof dataObj.null_counts === "object"
        ? Object.entries(dataObj.null_counts)
        : Object.entries(dataObj).filter(([, v]) => typeof v === "number");

    if (fallbackEntries.length > 0) {
      const barRows = fallbackEntries.map(([k, v]) => ({ metric: k, value: toNumeric(v) }));
      return {
        kind: "summary",
        rows: barRows.map((r) => ({ column: r.metric, mean: r.value, min: 0, max: r.value, count: 1 })),
        barLabelKey: "metric",
        barValueKey: "value",
        barRows,
        tableRows: barRows,
        rowCount: typeof dataObj.row_count === "number" ? dataObj.row_count : undefined,
      };
    }
  }

  return null;
}

