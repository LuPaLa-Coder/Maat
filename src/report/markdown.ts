import { stateLabel, type VerifyReport } from "../verify.js";

const cell = (s: string): string => s.replace(/\|/g, "\\|");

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
  return `${lines.join("\n")}\n`;
}
