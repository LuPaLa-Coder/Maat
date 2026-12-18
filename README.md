# Maat

Gate deterministico per SDD + EDD: verifica che ogni criterio di accettazione di una spec sia coperto da test eseguiti e superati, o da un'evidenza manuale approvata da un umano. Funziona con qualunque coding agent e qualunque framework di test che produca JUnit XML.

Stato: fase F1 implementata (config, parsing, lint, JUnit, verify, manifest). Evidenze manuali (F2) e MCP (F3) non ancora. La spec è in [`spec/maat.spec.md`](spec/maat.spec.md), scritta nel formato che Maat verifica.

```
maat init        # crea maat.config.yml
maat lint        # controlli statici sugli ID della spec
maat verify      # calcola gli stati dai risultati JUnit; exit 1 se il gate è rosso
maat manifest    # genera o confronta maat.manifest.json
maat attest ID   # propone un'evidenza manuale (F2, non ancora disponibile)
```

## Installazione e uso

Richiede Node ≥ 22. Dal repository:

```
npm install
npm run build
node dist/cli.js lint        # oppure, con il bin collegato: npx maat lint
```

Exit code: 0 ok · 1 gate/lint/check non superato · 2 configurazione, input o uso errato.
`maat verify --phase F1 --format json --out report.json` produce il report JSON. I test coprono un criterio se l'ID compare nel nome del testcase o nella property `maat.covers` del JUnit XML.

Il frammento da incollare nell'`AGENTS.md` dei progetti è in [`templates/AGENTS.md`](templates/AGENTS.md).

Collaudo completo: `npm run selfcheck` (build, test, `maat lint`, `maat verify --phase F1`).

Licenza: Apache-2.0 (vedi [`LICENSE`](LICENSE)).
