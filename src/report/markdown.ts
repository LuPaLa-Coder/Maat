import { stateLabel, type VerifyReport } from "../verify.js";

const cell = (s: string): string => s.replace(/\s*[\r\n]+\s*/g, " ").replace(/\|/g, "\\|");

export function renderMarkdown(report: VerifyReport): string {
  const lines: string[] = [];
  lines.push("# Maat — report di verifica", "");
  lines.push(`Fase: ${report.phase ?? "tutte"} · Gate: ${report.gate === "pass" ? "PASS" : "FAIL"}`, "");
  const s = report.summary;
  lines.push(
    `Nel perimetro: ${s.SUPERATO} superati, ${s.FALLITO} falliti, ${s.NON_ESEGUITO} non eseguiti, ${s.NON_APPLICABILE} non applicabili.`,
    "",
  );
  for (const h of report.hints) lines.push(`Nota: ${h}`, "");
  lines.push("| ID | Fase | Perimetro | Stato | Motivo |", "|----|------|-----------|-------|--------|");
  for (const c of report.criteria) {
    lines.push(
      `| ${c.id} | ${c.phase} | ${c.inScope ? "dentro" : "fuori"} | ${stateLabel(c)} | ${cell(c.reason)} |`,
    );
  }
  if (report.evidence.length > 0) {
    lines.push("", "## Evidenze manuali", "", "| ID | File | Stato | Motivo |", "|----|------|-------|--------|");
    for (const e of report.evidence) lines.push(`| ${cell(e.criterion)} | ${cell(e.file)} | ${e.state} | ${cell(e.reason)} |`);
  }
  return `${lines.join("\n")}\n`;
}
