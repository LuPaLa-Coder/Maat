import { describe, expect, it } from "vitest";
import { makeProject, maat } from "./helpers.js";

const SPEC = [
  "REQ-01 — Requisito",
  "REQ-01 — Duplicato",
  "REQ-02 — Mai coperto",
  "",
  "AC-01 — Criterio",
  "Riferimenti: REQ-01, REQ-99. Fase: F1.",
  "",
  "AC-1 — Fuori schema",
  "",
  "```",
  "REQ-77 — dentro il codice",
  "```",
].join("\n");

describe("lint", () => {
  it("AC-02 segnala duplicato, pendente e fuori schema con file e riga; ignora il codice; exit 1", async () => {
    const dir = makeProject({ "spec.md": SPEC });
    const r = await maat(["lint"], dir);
    const lines = r.out.trim().split("\n");
    const errors = lines.filter((l) => l.includes(": error "));
    expect(errors).toEqual([
      "spec.md:2: error MAAT-L001 ID REQ-01 definito più volte",
      "spec.md:6: error MAAT-L002 riferimento a REQ-99 non definito",
      expect.stringMatching(/^spec\.md:8: error MAAT-L003 ID AC-1 non conforme/),
    ]);
    expect(r.out).not.toContain("REQ-77");
    expect(r.code).toBe(1);
  });

  it("REQ-07 L004 e L005 sono warning e non fanno fallire il lint", async () => {
    const dir = makeProject({
      "spec.md": "REQ-01 — Uno\nREQ-02 — Due\n\nAC-01 — Criterio\nRiferimenti: REQ-01.\n",
      "tests/a.txt": "niente ID qui",
    });
    const r = await maat(["lint"], dir);
    expect(r.out).toContain("spec.md:2: warning MAAT-L005 requisito REQ-02 non referenziato da nessun criterio");
    expect(r.out).toContain("spec.md:4: warning MAAT-L004 criterio AC-01 non citato in nessun sorgente di test");
    expect(r.code).toBe(0);
  });

  it("REQ-07 L004 sparisce quando il test cita il criterio; ID in exceptions non è pendente", async () => {
    const dir = makeProject({
      "spec.md": "REQ-01 — Uno\n\nAC-01 — Criterio\nRiferimenti: REQ-01, REQ-50.\n",
      "tests/a.txt": "it('AC-01 fa cose')",
      "maat.exceptions.yml": "ids: [{ id: REQ-50, description: fuori testo }]\n",
    });
    const r = await maat(["lint"], dir);
    expect(r.out).toBe("");
    expect(r.code).toBe(0);
  });

  it("REQ-08 ordine deterministico per file, riga, codice", async () => {
    const dir = makeProject({ "spec.md": SPEC });
    const a = await maat(["lint"], dir);
    const b = await maat(["lint"], dir);
    expect(a.out).toBe(b.out);
  });
});
