# Maat

🇬🇧 [English](README.md) · 🇮🇹 Italiano

Gate deterministico per SDD (spec-driven development) + EDD (eval-driven development): verifica che ogni criterio di accettazione di una spec sia coperto da test eseguiti e superati, o da un'evidenza manuale approvata da un umano. Funziona con qualunque coding agent e qualunque framework di test che produca JUnit XML.

## Indipendente dal linguaggio

Maat non legge il codice: legge la spec in Markdown e i risultati in JUnit XML. Il linguaggio del progetto, il framework di test e il coding agent non contano. Basta che i test producano JUnit XML e citino gli ID dei criteri. Esempi pronti per TypeScript, .NET e Java in [`templates/examples/`](templates/examples/).

## Perché il nome

Maat è la dea egizia della verità e dell'ordine. Nel giudizio dei morti il cuore del defunto veniva pesato contro la sua piuma: se pesava di più, il verdetto era negativo. Qui il cuore è la dichiarazione "ho finito" del coding agent, la piuma sono le evidenze (test eseguiti e superati, approvazioni umane). Nessuna fiducia sulla parola: o la bilancia regge o il gate resta rosso.

Stato: fasi F1 (config, parsing, lint, JUnit, verify, manifest) e F2 (evidenze manuali) implementate. Skill e server MCP (F3) non ancora. La spec è in [`spec/maat.spec.md`](spec/maat.spec.md), scritta nel formato che Maat verifica.

```
maat init        # crea maat.config.yml
maat lint        # controlli statici sugli ID della spec
maat verify      # calcola gli stati dai risultati JUnit e dalle evidenze; exit 1 se il gate è rosso
maat manifest    # genera o confronta maat.manifest.json
maat attest ID   # propone un'evidenza manuale legata a HEAD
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

Se i test citano gli ID senza trattino (`CL16_…` per `CL-16`), non serve rinominarli: in `maat.config.yml` aggiungi sotto `tests` la riga `id_forms: ['{prefix}{rest}']`. Se ci sono test con ID senza trattino che non coprono nulla, `verify` lo segnala con una nota.

Il frammento da incollare nell'`AGENTS.md` dei progetti è in [`templates/AGENTS.md`](templates/AGENTS.md) ([versione inglese](templates/AGENTS.en.md)).

## Evidenze manuali

Per i criteri che nessun test può coprire. Chiunque, agente compreso, può proporre:

```
maat attest AC-07 --build 1.4.0 --configuration staging --dataset demo \
  --at 2026-01-15T10:30:00Z --expected "200" --actual "200" \
  --log logs/run.txt --scope 'deploy/**'
```

Il file nasce in `.maat/evidence/` con `status: proposta`. Per approvarlo un umano lo controlla, scrive `status: approvata` e lo committa con la propria firma (`git commit -S`). Il fingerprint della chiave va in `approval.approvers`: per SSH lo dà `ssh-keygen -lf chiave.pub`.

L'evidenza scade quando cambia un file nei glob di `scope` (sintassi glob dei pathspec git, senza graffe); senza `scope` scade a ogni file modificato. Il report elenca ogni evidenza con stato e motivo.

Da sapere:
- la chiave dell'approvatore non deve essere utilizzabile dall'agente: serve una passphrase o una chiave hardware;
- chi può modificare `maat.config.yml` può aggiungersi agli approvatori: proteggi il file con la code review;
- in CI serve la storia completa (`fetch-depth: 0`) e, per le firme GPG, la chiave pubblica importata; squash e rebase riscrivono i commit e invalidano le evidenze;
- `approval.mode: author` controlla solo l'email dell'autore, che un agente può usare: il report lo segnala.

## Usarlo su un progetto esistente, con un coding agent

Incolla questo testo nel coding agent (Claude Code, Copilot, OpenCode, altri) dentro il progetto da verificare:

````
Configura e lancia Maat (gate deterministico spec→test) su questo progetto. Maat si usa con `npx github:LuPaLa-Coder/Maat <comando>` (serve Node >= 22). Non fare commit e non modificare i test per farli passare.

1. Trova la spec: il file .md con più definizioni di ID (es. `AC-XX-01 — Titolo` in intestazione, paragrafo o prima cella di tabella). Maat ignora gli ID tra backtick e nei blocchi di codice: se le definizioni sono tra backtick, dimmelo prima di procedere.
2. Esegui `npx github:LuPaLa-Coder/Maat init`, poi adatta `maat.config.yml`: `specs` sul file trovato, `prefixes` con i prefissi realmente usati (AC = criterion, REQ = requirement, DEC = decision, OBJ = objective) e pattern regex che l'ID intero deve rispettare, `phases` dalle righe "Fase:" della spec (altrimenti [F1]), `tests.sources` sulle cartelle dei test, `results.junit` su dove i test scrivono l'XML.
3. Fai produrre ai test un JUnit XML: per .NET aggiungi il pacchetto `JunitXml.TestLogger` ai progetti di test e lancia `dotnet test --logger "junit;LogFilePath=$PWD/TestResults/{assembly}.xml"`; per altri stack usa il reporter JUnit del framework. Un test copre un criterio se l'ID sta nel nome del testcase o nella property `maat.covers`.
4. Lancia in ordine: `npx github:LuPaLa-Coder/Maat lint`, i test, `npx github:LuPaLa-Coder/Maat verify --phase <ultima fase>`, `npx github:LuPaLa-Coder/Maat manifest`.
5. Riportami: config scritta, file modificati, output di lint (errori e warning), tabella di verify con gli stati, e quali criteri non hanno test. Non dichiarare il lavoro completato se un exit code è diverso da 0: elenca cosa manca.
````

Per la regola permanente (lint prima di implementare, verify prima di dichiarare finito) incolla [`templates/AGENTS.md`](templates/AGENTS.md) nell'`AGENTS.md` del progetto.

Collaudo completo: `npm run selfcheck` (build, test, `maat lint`, `maat verify --phase F2`, `maat manifest --check`).

Licenza: Apache-2.0 (vedi [`LICENSE`](LICENSE)).
