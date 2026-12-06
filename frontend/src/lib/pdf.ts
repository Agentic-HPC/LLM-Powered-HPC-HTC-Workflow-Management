import type { JobDetail } from "@/lib/api";

type PdfBlock =
  | { kind: "text"; text: string; bold?: boolean; size?: number; spaceAfter?: number }
  | { kind: "barChart"; title: string; rows: Record<string, any>[]; spaceAfter?: number }
  | { kind: "lineChart"; title: string; rows: Record<string, any>[]; spaceAfter?: number }
  | {
      kind: "resourceChart";
      title: string;
      samples: { elapsed_seconds: number; cpu_percent: number; gpu_percent: number; memory_percent: number }[];
      spaceAfter?: number;
    };

function sanitizePdfText(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2192/g, "->")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapText(text: string, maxChars: number): string[] {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = "";
    for (const word of words) {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= maxChars) {
        current += " " + word;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function drawText(x: number, y: number, text: string, size = 8, bold = false, rgb = "0.25 0.30 0.38"): string {
  const font = bold ? "F2" : "F1";
  return `BT /${font} ${size} Tf ${rgb} rg ${x.toFixed(1)} ${y.toFixed(1)} Td (${sanitizePdfText(text)}) Tj ET\n`;
}

function renderBarChart(x: number, topY: number, width: number, rows: Record<string, any>[]): { cmd: string; usedH: number } {
  const keys = Object.keys(rows[0] || {});
  if (keys.length < 2) return { cmd: "", usedH: 0 };
  const labelKey = keys[0];
  const valKey = keys[1];
  const plotRows = rows.slice(0, 14);

  const chartH = 145;
  const padLeft = 48;
  const padRight = 14;
  const padTop = 22;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;
  const plotX = x + padLeft;
  const plotBaseY = topY - chartH + padBottom;

  const vals = plotRows.map((r) => Number(r[valKey]) || 0);
  const minVal = Math.min(0, ...vals);
  const maxVal = Math.max(0.001, ...vals);
  const span = maxVal - minVal || 1;

  let cmd = "";
  // Background box
  cmd += `0.97 0.98 0.99 rg 0.88 0.91 0.94 RG 0.8 w ${x} ${topY - chartH} ${width} ${chartH} re B\n`;
  cmd += drawText(x + 10, topY - 14, `${valKey} by ${labelKey}`, 9, true, "0.06 0.09 0.16");

  // Horizontal gridlines + Y ticks
  for (let i = 0; i <= 4; i++) {
    const frac = i / 4;
    const gy = plotBaseY + frac * plotH;
    const tickVal = minVal + frac * span;
    cmd += `0.86 0.89 0.93 RG 0.5 w ${plotX} ${gy.toFixed(1)} m ${plotX + plotW} ${gy.toFixed(1)} l S\n`;
    cmd += drawText(x + 6, gy - 3, tickVal >= 1000 ? `${(tickVal / 1000).toFixed(1)}k` : tickVal.toFixed(1), 7, false, "0.40 0.45 0.54");
  }

  // Bars
  const slotW = plotW / plotRows.length;
  const barW = Math.min(34, Math.max(8, slotW * 0.58));
  const zeroY = plotBaseY + ((0 - minVal) / span) * plotH;

  plotRows.forEach((row, idx) => {
    const val = Number(row[valKey]) || 0;
    const bx = plotX + idx * slotW + (slotW - barW) / 2;
    const valY = plotBaseY + ((val - minVal) / span) * plotH;
    const rectY = Math.min(zeroY, valY);
    const rectH = Math.max(1.5, Math.abs(valY - zeroY));

    cmd += `0.02 0.71 0.83 rg ${bx.toFixed(1)} ${rectY.toFixed(1)} ${barW.toFixed(1)} ${rectH.toFixed(1)} re f\n`;

    const valTxt = Number.isInteger(val) ? String(val) : val.toFixed(1);
    cmd += drawText(bx, Math.max(zeroY, valY) + 3, valTxt, 6.5, true, "0.05 0.35 0.45");

    const rawLabel = String(row[labelKey] ?? "");
    const shortLabel = rawLabel.length > 9 ? rawLabel.slice(0, 8) + "." : rawLabel;
    cmd += drawText(bx, plotBaseY - 12, shortLabel, 6.5, false, "0.28 0.33 0.41");
  });

  return { cmd, usedH: chartH };
}

function renderLineChart(x: number, topY: number, width: number, title: string, rows: Record<string, any>[]): { cmd: string; usedH: number } {
  const keys = Object.keys(rows[0] || {});
  if (keys.length < 2) return { cmd: "", usedH: 0 };
  const xKey = keys[0];
  const yKey = keys[1];

  const chartH = 145;
  const padLeft = 48;
  const padRight = 16;
  const padTop = 22;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;
  const plotX = x + padLeft;
  const plotBaseY = topY - chartH + padBottom;

  const vals = rows.map((r) => Number(r[yKey]) || 0);
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const span = maxVal - minVal || 1;

  let cmd = "";
  cmd += `0.97 0.98 0.99 rg 0.88 0.91 0.94 RG 0.8 w ${x} ${topY - chartH} ${width} ${chartH} re B\n`;
  cmd += drawText(x + 10, topY - 14, `${title} (${yKey} over ${xKey})`, 9, true, "0.06 0.09 0.16");

  for (let i = 0; i <= 4; i++) {
    const frac = i / 4;
    const gy = plotBaseY + frac * plotH;
    const tickVal = minVal + frac * span;
    cmd += `0.86 0.89 0.93 RG 0.5 w ${plotX} ${gy.toFixed(1)} m ${plotX + plotW} ${gy.toFixed(1)} l S\n`;
    cmd += drawText(x + 6, gy - 3, tickVal >= 1000 ? `${(tickVal / 1000).toFixed(1)}k` : tickVal.toFixed(1), 7, false, "0.40 0.45 0.54");
  }

  // Polyline
  if (rows.length === 1) {
    const px = plotX + plotW / 2;
    const py = plotBaseY + plotH / 2;
    cmd += `0.02 0.71 0.83 rg ${px - 2} ${py - 2} 4 4 re f\n`;
  } else {
    cmd += "0.02 0.71 0.83 RG 1.6 w ";
    rows.forEach((row, idx) => {
      const px = plotX + (idx / (rows.length - 1)) * plotW;
      const py = plotBaseY + (((Number(row[yKey]) || 0) - minVal) / span) * plotH;
      cmd += `${px.toFixed(1)} ${py.toFixed(1)} ${idx === 0 ? "m" : "l"} `;
    });
    cmd += "S\n";
  }

  // Start / Mid / End X labels
  const firstLabel = String(rows[0][xKey] ?? "");
  const midLabel = String(rows[Math.floor(rows.length / 2)][xKey] ?? "");
  const lastLabel = String(rows[rows.length - 1][xKey] ?? "");
  cmd += drawText(plotX, plotBaseY - 12, firstLabel, 7, false, "0.35 0.40 0.48");
  if (rows.length > 2) {
    cmd += drawText(plotX + plotW / 2 - 20, plotBaseY - 12, midLabel, 7, false, "0.35 0.40 0.48");
  }
  cmd += drawText(plotX + plotW - 46, plotBaseY - 12, lastLabel, 7, false, "0.35 0.40 0.48");

  return { cmd, usedH: chartH };
}

function renderResourceChart(
  x: number,
  topY: number,
  width: number,
  title: string,
  samples: { elapsed_seconds: number; cpu_percent: number; gpu_percent: number; memory_percent: number }[]
): { cmd: string; usedH: number } {
  const chartH = 140;
  const padLeft = 40;
  const padRight = 16;
  const padTop = 24;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;
  const plotX = x + padLeft;
  const plotBaseY = topY - chartH + padBottom;

  let cmd = "";
  cmd += `0.97 0.98 0.99 rg 0.88 0.91 0.94 RG 0.8 w ${x} ${topY - chartH} ${width} ${chartH} re B\n`;
  cmd += drawText(x + 10, topY - 14, title, 9, true, "0.06 0.09 0.16");

  // Legend
  cmd += "0.02 0.71 0.83 rg " + `${x + width - 170} ${topY - 14} 7 7 re f\n`;
  cmd += drawText(x + width - 160, topY - 14, "CPU", 7.5, true, "0.02 0.50 0.65");
  cmd += "0.96 0.62 0.04 rg " + `${x + width - 122} ${topY - 14} 7 7 re f\n`;
  cmd += drawText(x + width - 112, topY - 14, "GPU", 7.5, true, "0.75 0.45 0.02");
  cmd += "0.06 0.73 0.51 rg " + `${x + width - 74} ${topY - 14} 7 7 re f\n`;
  cmd += drawText(x + width - 64, topY - 14, "Memory", 7.5, true, "0.04 0.52 0.35");

  for (let i = 0; i <= 4; i++) {
    const frac = i / 4;
    const gy = plotBaseY + frac * plotH;
    cmd += `0.86 0.89 0.93 RG 0.5 w ${plotX} ${gy.toFixed(1)} m ${plotX + plotW} ${gy.toFixed(1)} l S\n`;
    cmd += drawText(x + 8, gy - 3, `${i * 25}%`, 7, false, "0.40 0.45 0.54");
  }

  const series: { key: "cpu_percent" | "gpu_percent" | "memory_percent"; rgb: string }[] = [
    { key: "cpu_percent", rgb: "0.02 0.71 0.83" },
    { key: "gpu_percent", rgb: "0.96 0.62 0.04" },
    { key: "memory_percent", rgb: "0.06 0.73 0.51" },
  ];

  for (const s of series) {
    if (samples.length === 1) {
      const px = plotX + plotW / 2;
      const py = plotBaseY + (Math.min(100, Math.max(0, samples[0][s.key])) / 100) * plotH;
      cmd += `${s.rgb} rg ${(px - 2).toFixed(1)} ${(py - 2).toFixed(1)} 4 4 re f\n`;
    } else {
      cmd += `${s.rgb} RG 1.5 w `;
      samples.forEach((sample, idx) => {
        const px = plotX + (idx / (samples.length - 1)) * plotW;
        const py = plotBaseY + (Math.min(100, Math.max(0, sample[s.key])) / 100) * plotH;
        cmd += `${px.toFixed(1)} ${py.toFixed(1)} ${idx === 0 ? "m" : "l"} `;
      });
      cmd += "S\n";
    }
  }

  cmd += drawText(plotX, plotBaseY - 11, `${samples[0].elapsed_seconds}s`, 7, false, "0.35 0.40 0.48");
  if (samples.length > 1) {
    cmd += drawText(
      plotX + plotW - 30,
      plotBaseY - 11,
      `${samples[samples.length - 1].elapsed_seconds}s`,
      7,
      false,
      "0.35 0.40 0.48"
    );
  }

  return { cmd, usedH: chartH };
}

function buildPdfBytes(blocks: PdfBlock[]): Uint8Array {
  const PAGE_W = 612;
  const PAGE_H = 792;
  const MARGIN_X = 48;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;
  const START_Y = 744;
  const MIN_Y = 56;

  const pages: string[] = [];
  let stream = "";
  let y = START_Y;

  const pushPage = () => {
    if (stream) pages.push(stream);
    stream = "";
    y = START_Y;
  };

  for (const block of blocks) {
    if (block.kind === "text") {
      const size = block.size ?? 10;
      const lineHeight = Math.round(size * 1.45);
      const maxChars = Math.max(40, Math.floor(CONTENT_W / (size * 0.54)));
      const wrapped = wrapText(block.text, maxChars);

      for (const line of wrapped) {
        if (y < MIN_Y) pushPage();
        if (line) {
          stream += drawText(MARGIN_X, y, line, size, !!block.bold, "0.08 0.11 0.18");
        }
        y -= lineHeight;
      }
      if (block.spaceAfter) y -= block.spaceAfter;
    } else if (block.kind === "barChart") {
      if (y - 150 < MIN_Y) pushPage();
      const { cmd, usedH } = renderBarChart(MARGIN_X, y, CONTENT_W, block.rows);
      stream += cmd;
      y -= usedH + (block.spaceAfter ?? 12);
    } else if (block.kind === "lineChart") {
      if (y - 150 < MIN_Y) pushPage();
      const { cmd, usedH } = renderLineChart(MARGIN_X, y, CONTENT_W, block.title, block.rows);
      stream += cmd;
      y -= usedH + (block.spaceAfter ?? 12);
    } else if (block.kind === "resourceChart") {
      if (y - 145 < MIN_Y) pushPage();
      const { cmd, usedH } = renderResourceChart(MARGIN_X, y, CONTENT_W, block.title, block.samples);
      stream += cmd;
      y -= usedH + (block.spaceAfter ?? 12);
    }
  }
  pushPage();

  if (pages.length === 0) {
    pages.push(drawText(48, 744, "Empty Report", 11));
  }

  const objects: string[] = [];
  const pageObjIds: number[] = [];
  for (let i = 0; i < pages.length; i++) {
    pageObjIds.push(5 + i * 2);
  }

  objects[1] = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n";
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>\nendobj\n`;
  objects[3] = "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n";
  objects[4] = "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n";

  const encoder = new TextEncoder();
  for (let i = 0; i < pages.length; i++) {
    const pageId = 5 + i * 2;
    const contentId = pageId + 1;
    const content = pages[i];
    const contentLen = encoder.encode(content).length;
    objects[pageId] =
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`;
    objects[contentId] =
      `${contentId} 0 obj\n<< /Length ${contentLen} >>\nstream\n${content}endstream\nendobj\n`;
  }

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let i = 1; i < objects.length; i++) {
    offsets[i] = encoder.encode(pdf).length;
    pdf += objects[i];
  }

  const xrefOffset = encoder.encode(pdf).length;
  pdf += `xref\n0 ${objects.length}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return encoder.encode(pdf);
}

export function exportJobAsPdf(job: JobDetail): void {
  const jobNum = job.job_number ?? job.id;
  const blocks: PdfBlock[] = [
    { kind: "text", text: `HPC/HTC AI Platform - Job #${jobNum} Report`, bold: true, size: 16, spaceAfter: 6 },
    { kind: "text", text: `Generated: ${new Date().toLocaleString()}`, size: 9, spaceAfter: 10 },
    { kind: "text", text: "Execution Summary", bold: true, size: 12, spaceAfter: 4 },
    { kind: "text", text: `Status: ${job.status.toUpperCase()} (${job.progress}%)`, size: 10 },
    { kind: "text", text: `Architecture: ${job.architecture} | Paradigm: ${job.processing_paradigm}`, size: 10 },
  ];

  if (job.node_name) {
    blocks.push({ kind: "text", text: `Assigned Node: ${job.node_name}`, size: 10 });
  }
  if (job.prompt) {
    blocks.push({ kind: "text", text: `Prompt: "${job.prompt}"`, size: 10, spaceAfter: 10 });
  } else {
    blocks.push({ kind: "text", text: "", spaceAfter: 6 });
  }

  // Simulated Resource Utilization Graph
  if (job.resource_samples && job.resource_samples.length > 0) {
    blocks.push({
      kind: "resourceChart",
      title: "Simulated Resource Utilization",
      samples: job.resource_samples,
      spaceAfter: 14,
    });
  }

  // Computed Output Graph (Bar or Line)
  const chart = job.result?.chart_data;
  if (chart && Array.isArray(chart.data) && chart.data.length > 0) {
    if (chart.type === "bar") {
      blocks.push({
        kind: "barChart",
        title: "Computed Output Chart",
        rows: chart.data,
        spaceAfter: 14,
      });
    } else if (chart.type === "line") {
      blocks.push({
        kind: "lineChart",
        title: "Computed Output Trend",
        rows: chart.data,
        spaceAfter: 14,
      });
    }
  }

  if (job.result?.report_markdown) {
    blocks.push({ kind: "text", text: "AI Narrative Report", bold: true, size: 12, spaceAfter: 4 });
    blocks.push({ kind: "text", text: job.result.report_markdown, size: 10, spaceAfter: 10 });
  }

  const data = chart?.data;
  if (Array.isArray(data) && data.length > 0) {
    blocks.push({ kind: "text", text: `Computed Results (${data.length} rows)`, bold: true, size: 12, spaceAfter: 4 });
    const cols = Object.keys(data[0]);
    blocks.push({ kind: "text", text: cols.join("  |  "), bold: true, size: 9, spaceAfter: 2 });
    for (const row of data.slice(0, 60)) {
      blocks.push({ kind: "text", text: cols.map((c) => String(row[c] ?? "")).join("  |  "), size: 9 });
    }
    if (data.length > 60) {
      blocks.push({ kind: "text", text: `... (${data.length - 60} additional rows truncated)`, size: 9, spaceAfter: 8 });
    } else {
      blocks.push({ kind: "text", text: "", spaceAfter: 6 });
    }
  } else if (job.result?.metrics) {
    blocks.push({ kind: "text", text: "Computed Metrics", bold: true, size: 12, spaceAfter: 4 });
    blocks.push({ kind: "text", text: JSON.stringify(job.result.metrics, null, 2), size: 9, spaceAfter: 10 });
  }

  if (job.result?.engine_metadata) {
    blocks.push({ kind: "text", text: "Engine Metadata", bold: true, size: 12, spaceAfter: 4 });
    blocks.push({ kind: "text", text: JSON.stringify(job.result.engine_metadata), size: 9, spaceAfter: 10 });
  }

  if (job.logs.length > 0) {
    blocks.push({ kind: "text", text: "Agent Execution Log", bold: true, size: 12, spaceAfter: 4 });
    for (const log of job.logs) {
      blocks.push({
        kind: "text",
        text: `[${new Date(log.created_at).toLocaleTimeString()}] [${log.agent_name}] ${log.message}`,
        size: 8,
      });
    }
  }

  const bytes = buildPdfBytes(blocks);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `job-${jobNum}-report.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
