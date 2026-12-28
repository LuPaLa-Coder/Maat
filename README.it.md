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

Maat non dà verde a vuoto:
- se nella spec non riconosce nessun criterio, `lint` esce con 1 e `verify` con 2;
- lo stesso vale se un criterio ha una `Fase:` che non è fra le `phases` configurate: aggiungila a `maat.config.yml` o correggi la spec;
- `verify` avvisa, senza cambiare exit code, se i risultati dei test sono più vecchi della spec o dei test, e se un test cita un criterio che non esiste.

Se i test citano gli ID senza trattino (`CL16_…` per `CL-16`), non serve rinominarli: in `maat.config.yml` aggiungi sotto `tests` la riga `id_forms: ['{prefix}{rest}']`. Se ci sono test con ID senza trattino che non coprono nulla, `verify` lo segnala con una nota.

Il frammento da incollare nell'`AGENTS.md` dei progetti è in [`templates/AGENTS.md`](templates/AGENTS.md) ([versione inglese](templates/AGENTS.en.md)).

## Evidenze manuali

Alcuni criteri nessun test li può verificare: "il deploy in staging risponde", "la stampa è leggibile". Per questi si scrive un'**evidenza**, cioè un file che dice che cosa è stato controllato e con quale risultato, e una persona la approva.

**L'approvazione è quella della pull request. Non servono chiavi né firme**, e funziona allo stesso modo su Windows, macOS e Linux, con GitHub e Azure DevOps.

### Come si fa

**1. Si propone l'evidenza**, a mano o tramite l'agente, su un branch di lavoro:

```
maat attest AC-07 --build 1.4.0 --configuration staging --dataset demo \
  --at 2026-01-15T10:30:00Z --expected "200" --actual "200" \
  --log logs/run.txt --scope 'deploy/**'
```

Maat crea un file in `.maat/evidence/`, legato al commit corrente. `--scope` indica i file da cui dipende la verifica. Se manca un campo, Maat lo dice: si completa aprendo il file.

**2. Si fa il commit e si apre la PR** verso `main`. Il campo `status: proposta` resta com'è.

**3. Le persone incaricate leggono il file nella PR e premono *Approve*.**

**4. Si completa la PR.** Da quel momento `maat verify` dà il criterio come `SUPERATO (manuale)`.

### Configurazione

È quella predefinita, già presente nel file creato da `maat init`:

```yaml
approval:
  mode: review
  branch: main     # il vostro branch protetto
```

Se il file contiene `mode: signed` perché è stato creato con una versione precedente, sostituisci il blocco `approval` con questo.

### Policy del branch (da impostare una volta)

Maat considera approvato ciò che è arrivato su `origin/main`: a garantire che ci arrivi solo con l'ok di una persona sono le policy. **Senza policy l'approvazione non vale nulla.**

| Regola | Azure DevOps (*Branch policies*) | GitHub (*Rulesets*) |
|--------|----------------------------------|---------------------|
| Solo PR, con N approvazioni | *Require a minimum number of reviewers* | *Require a pull request before merging* |
| Chi apre la PR non si approva da solo | *Allow requestors to approve their own changes* disattivato | già così |
| Nuovo push, voti azzerati | *Reset all approval votes* | *Dismiss stale pull request approvals* |
| Revisori fissi su `.maat/evidence/` e `maat.config.yml` | *Automatically included reviewers* con filtro sul percorso | `CODEOWNERS` e *Require review from Code Owners* |
| Maat obbligatorio | *Build validation* | *Require status checks to pass* |

Se gli approvatori sono più di uno, N stabilisce se ne basta uno o se ne servono di più. L'agente non deve poter approvare con l'account di una persona.

### Pipeline

Nella pipeline della PR si aggiunge `--in-review`: l'evidenza non è ancora su `main`, quindi conta come `IN_REVIEW`, in attesa di approvazione, e il controllo può passare. Altrove l'opzione non si usa. Serve sempre la storia git completa.

Azure DevOps:

```yaml
steps:
  - checkout: self
    fetchDepth: 0
  - task: UseNode@1
    inputs: { version: '22.x' }
  # qui i test, che producono il JUnit XML
  - ${{ if eq(variables['Build.Reason'], 'PullRequest') }}:
    - script: npx --yes github:LuPaLa-Coder/Maat verify --phase F1 --in-review
  - ${{ else }}:
    - script: npx --yes github:LuPaLa-Coder/Maat verify --phase F1
```

GitHub Actions:

```yaml
steps:
  - uses: actions/checkout@v7
    with: { fetch-depth: 0 }
  - uses: actions/setup-node@v7
    with: { node-version: 22 }
  # qui i test, che producono il JUnit XML
  - run: npx --yes github:LuPaLa-Coder/Maat verify --phase F1 ${{ github.event_name == 'pull_request' && '--in-review' || '' }}
```

### Quando scade

L'evidenza scade quando cambia un file nei glob di `scope`; senza `scope`, a ogni file modificato. A quel punto si ripete la verifica e si propone una nuova evidenza. I glob seguono la sintassi dei pathspec git, senza graffe.

| Stato nel report | Che cosa fare |
|------------------|---------------|
| `VALIDA` | Niente. |
| `IN_REVIEW` | Leggere il file e approvare la PR. |
| `NON_APPROVATA` | Portarla su `main` con una PR approvata. Se c'è già, eseguire `git fetch`. |
| `SCADUTA` | Rifare la verifica: il report dice quale file è cambiato. |
| `NON_VALIDA` | Correggere ciò che indica il motivo: campo mancante, clone parziale, commit assente. |

**Se chiudete le PR con squash o rebase**, create l'evidenza dopo che il codice è già su `main`, in una PR a parte: altrimenti il commit a cui è legata sparisce dalla storia e risulta `NON_VALIDA`.

### Alternativa: commit firmati (`mode: signed`)

Solo per chi usa già le chiavi di firma e non vuole dipendere dalle policy del branch. Tutti gli altri possono saltare questa parte.

**Perché la firma.** Nome ed email di un commit li può scrivere chiunque, anche un agente. La firma invece si fa con una chiave privata protetta da passphrase: se è valida, ha approvato chi possiede quella chiave.

**Preparazione, una volta sola.** Crea una chiave dedicata e di' a git di usarla in questo repository:

```
ssh-keygen -t ed25519 -f ~/.ssh/maat_firma       # scegli una passphrase
git config gpg.format ssh
git config user.signingkey ~/.ssh/maat_firma
ssh-keygen -lf ~/.ssh/maat_firma.pub             # mostra l'impronta SHA256:…
```

Poi metti l'impronta in `maat.config.yml` e committa:

```yaml
approval:
  mode: signed
  approvers: ['SHA256:…']
```

**Ogni approvazione.** Controlla il file, cambia `status: proposta` in `status: approvata` e firma il commit (git chiede la passphrase):

```
git add .maat/evidence
git commit -S -m "Approva evidenza AC-07"
maat verify        # AC-07 risulta SUPERATO (manuale)
```

Da sapere:
- la chiave non deve essere utilizzabile dall'agente: serve una passphrase o una chiave hardware, e non va caricata in `ssh-agent`, che firmerebbe senza chiedere nulla;
- basta la firma di uno degli approvatori; chi può modificare `maat.config.yml` può aggiungersi all'elenco, quindi proteggi il file con la code review;
- per le firme GPG, in CI va importata la chiave pubblica; squash e rebase fanno perdere le firme;
- `mode: author` controlla solo l'email dell'autore, che un agente può usare: il report lo segnala.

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
