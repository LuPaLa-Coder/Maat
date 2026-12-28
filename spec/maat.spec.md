---
id: MAAT
version: 0.1.0-draft
status: proposta
phases: [F1, F2, F3, F4]
---

# Maat — specifica

Maat rende verificabile in modo deterministico lo sviluppo guidato da specifiche (SDD) ed eval (EDD), indipendentemente dal coding agent usato (Claude Code, OpenCode, GitHub Copilot, altri).

Questa specifica è scritta nel formato che Maat stesso verifica: è il primo caso di collaudo.

## 1. Obiettivi e non obiettivi

| ID | Obiettivo | Indicatore |
|----|-----------|------------|
| OBJ-01 | Gate deterministico | Stesso input (spec, risultati, evidenze, commit) → stesso esito e stesso exit code, senza chiamate a modelli. |
| OBJ-02 | Tracciabilità verificata | Ogni criterio nel perimetro ha uno stato calcolato da risultati di esecuzione o da evidenze approvate, mai da dichiarazioni. |
| OBJ-03 | Indipendenza da agente e stack | Lo stesso progetto si verifica con qualunque agente; qualunque framework che produca JUnit XML è supportato. |

Non obiettivi:
- valutare il comportamento dell'agente (routing, guardrail): estensione F4;
- generare spec, codice o test: compito di Seshat, Vulcan o dell'agente;
- sostituire la code review, che resta a valle (per il C# con Anubis, se installato);
- imporre un formato di testo dei requisiti: EARS e Given/When/Then sono ammessi, non richiesti.

## 2. Concetti

- **Spec**: file Markdown con front-matter YAML e ID stabili nel testo.
- **ID**: `<PREFISSO>-<parte>[-<parte>]`, prefissi e schema configurabili (es. `REQ-01`, `AC-23-04`, `T22-E2E-003`).
- **Criterio**: ID con prefisso di ruolo `criterion` (default `AC`). È l'unità su cui si calcola lo stato.
- **Copertura**: un test copre un criterio se l'ID del criterio compare nel nome del testcase o nella property `maat.covers` del JUnit XML.
- **Evidenza manuale**: file che attesta l'esito di una verifica non automatizzabile, legato a commit e ambito.
- **Manifest**: artefatto generato e versionato che fotografa ID, relazioni e coperture.
- **Stati del criterio**: `SUPERATO`, `FALLITO`, `NON_ESEGUITO`, `NON_APPLICABILE`. `SUPERATO` porta l'origine `auto` o `manuale`.

## 3. Decisioni

| ID | Decisione | Stato |
|----|-----------|-------|
| DEC-01 | Le eval valutano il prodotto generato; l'agente è una scatola nera. | approvata |
| DEC-02 | Spec in Markdown con ID stabili; prefissi configurabili; EARS/GWT facoltativi. | approvata |
| DEC-03 | Collegamento criterio→test letto dai risultati JUnit; il lint statico è solo preliminare. | approvata |
| DEC-04 | Manifest generato dallo strumento; a mano solo `maat.exceptions.yml`. | approvata |
| DEC-05 | Evidenza manuale legata al commit; un agente la propone, solo un umano la approva. | approvata |
| DEC-06 | L'evidenza manuale decade se il diff tocca i glob dichiarati; senza glob decade a ogni commit. | approvata |
| DEC-07 | Implementazione in TypeScript, distribuzione `npx`. | approvata |
| DEC-08 | Licenza Apache-2.0; repository locale, nessuna pubblicazione per ora. | approvata |
| DEC-09 | Approvazione umana: modalità `author` (debole) e `signed` (commit firmato con chiave non accessibile all'agente), alternative a quella predefinita (DEC-11). | approvata |
| DEC-10 | Integrazione facoltativa con Vulcan e Anubis, che lavorano solo su C#: se sono installati e il progetto è C#, Dispatch esegue `lint` prima di smistare e Anubis legge il report di `verify`. Maat non dipende da loro e non ne segnala l'assenza. | approvata |
| DEC-11 | Modalità di approvazione predefinita `review`: approva chi approva la PR verso il branch protetto. Nessuna chiave da gestire; la fiducia si sposta sulle policy del branch. | approvata |

Rischio legato a DEC-11: Maat non vede le policy. Se si può scrivere sul branch senza PR approvata, l'approvazione non vale nulla: il report lo ricorda sempre.

Rischio legato a DEC-09: gli agenti committano con l'identità git dell'utente, quindi la modalità `author` non distingue l'umano dall'agente. È ammessa solo con avviso esplicito nel report.

## 4. Requisiti

### 4.1 Configurazione

REQ-01 — Maat legge `maat.config.yml` dalla radice del progetto o dal percorso passato con `--config`. Contenuto minimo: percorsi delle spec, glob dei JUnit XML, glob dei sorgenti di test, prefissi con ruolo, schema regex per prefisso, approvatori, modalità di approvazione.

REQ-02 — `maat init` crea una configurazione commentata e non sovrascrive un file esistente senza `--force`.

REQ-03 — Configurazione non valida → exit code 2 con messaggio che indica chiave e motivo.

### 4.2 Parsing della spec

REQ-04 — Una *definizione* di ID è un ID all'inizio di una cella di tabella, di un'intestazione o di un paragrafo seguito da ` — ` o `:`. Ogni altra occorrenza è un *riferimento*.

REQ-05 — Il parser ignora front-matter, blocchi di codice e codice inline tra backtick, sia per definizioni e riferimenti sia per i marcatori di soglia.

REQ-06 — Per ogni criterio il parser estrae: requisiti e decisioni referenziati, fase (front-matter della sezione, riga `Fase:` o default di configurazione), marcatori di soglia indeterminata (`DA_DETERMINARE`, `TBD`, configurabili).

### 4.3 Lint statico

REQ-07 — `maat lint` segnala: ID definiti più volte, riferimenti a ID non definiti, ID non conformi allo schema del prefisso, criteri senza test candidati nel codice sorgente, requisiti senza criteri, spec senza alcun criterio riconosciuto, criteri con una fase non configurata.

REQ-08 — Ogni segnalazione ha codice stabile (`MAAT-Lxxx`), severità (`error`/`warning`), file e riga.

REQ-09 — Exit code: 0 senza `error`, 1 con almeno un `error`, 2 per errori di configurazione o lettura.

### 4.4 Lettura dei risultati

REQ-10 — Maat legge JUnit XML (varianti JUnit, xUnit/NUnit logger, pytest, Jest, Go, Playwright). Un testcase è `passed`, `failed` (failure o error) o `skipped`.

REQ-11 — Gli ID coperti si ricavano dal nome del testcase e dalla property `maat.covers` (lista separata da virgole).

REQ-12 — Un file JUnit malformato è un errore (exit 2), non un insieme vuoto di risultati.

REQ-25 — Un test può coprire un criterio anche con l'ID scritto in un'altra forma, dichiarata in `tests.id_forms` (per esempio `{prefix}{rest}` per riconoscere `CL16` come `CL-16`). Se nessuna forma lo riconduce a un criterio, il report segnala i test che citano un ID senza trattino.

### 4.5 Calcolo degli stati

REQ-13 — Regole, in ordine di precedenza:
1. `NON_APPLICABILE` se esiste una DEC in stato `approvata` che esclude il criterio dalla fase verificata;
2. `FALLITO` se almeno un testcase che lo copre è `failed`;
3. `NON_ESEGUITO` se il criterio contiene un marcatore di soglia indeterminata;
4. `SUPERATO (auto)` se almeno un testcase che lo copre è `passed` e nessuno è `failed`;
5. `SUPERATO (manuale)` se esiste un'evidenza manuale valida (REQ-20);
6. `NON_ESEGUITO` altrimenti, compreso il caso di soli testcase `skipped`.

REQ-14 — `maat verify --phase <F>` limita il gate ai criteri della fase indicata e delle precedenti; gli altri compaiono nel report come fuori perimetro. Se nel perimetro non c'è nessun criterio, il report lo segnala con una nota.

REQ-15 — Exit code di `verify`: 0 se ogni criterio nel perimetro è `SUPERATO` o `NON_APPLICABILE`, 1 altrimenti, 2 per errori di configurazione o input, compresi una spec senza criteri riconosciuti e un criterio con una fase non configurata, con o senza `--phase`.

REQ-16 — Output: report Markdown leggibile e JSON con schema versionato. Ordinamento deterministico per ID.

### 4.6 Manifest

REQ-17 — `maat manifest` genera `maat.manifest.json` con ID, definizioni, relazioni, coperture e voci da `maat.exceptions.yml`. Output deterministico: stesso input, stesso byte.

REQ-18 — `maat manifest --check` confronta il manifest generato con quello versionato e segnala: test rimossi che coprivano un criterio, criteri che perdono copertura, ID spariti. Se il criterio resta coperto e ha almeno tanti test nuovi quanti quelli spariti, la segnalazione dice che il test è stato rinominato o sostituito. L'exit code è 1 in entrambi i casi.

REQ-28 — `maat manifest`, con e senza `--check`, avvisa su stderr se un file di risultati JUnit è più vecchio di un file di `tests.sources`. `maat verify` fa lo stesso, confrontando anche i file della spec. L'avviso non cambia l'exit code, il manifest né il report.

REQ-29 — Se un test cita un ID con prefisso di criterio che non è definito né nella spec né in `maat.exceptions.yml`, il report di `verify` lo segnala con una nota. L'exit code non cambia.

REQ-30 — Un'opzione valida per un altro comando, o un argomento in più, produce exit code 2 con il nome dell'opzione o dell'argomento.

REQ-19 — `maat.exceptions.yml` ammette solo: ID non presenti nel testo (senza modificare la spec), riferimenti a verifiche manuali, responsabili.

### 4.7 Evidenze manuali (F2)

REQ-20 — Un'evidenza in `.maat/evidence/<ID>-<commit>.yml` è valida se:
- contiene build, configurazione, dataset, istante, risultato atteso, risultato ottenuto, riferimenti ai log, commit attestato, glob di ambito;
- è approvata secondo la modalità configurata (DEC-11 o DEC-09);
- nessun file modificato tra commit attestato e commit verificato ricade nei glob dichiarati (senza glob: nessun file modificato). I file in `.maat/evidence/` non contano: altrimenti il commit di approvazione farebbe scadere l'evidenza che approva.

Nelle modalità `signed` e `author` l'approvazione è il passaggio a `status: approvata` nell'ultimo commit che tocca il file. In modalità `signed` quel commit deve avere una firma valida e il fingerprint della chiave deve essere fra gli approvatori; un'email non basta. Vale il contenuto committato, non la copia di lavoro. Il commit attestato deve appartenere alla storia del commit verificato e il clone deve essere completo.

REQ-26 — La modalità predefinita è `review`, con branch `main`; se sono indicati approvatori senza modalità vale `signed`. In modalità `review` un'evidenza è approvata se il suo contenuto coincide con quello presente su `origin/<approval.branch>`; il campo `status` non conta, perché l'approvazione è la PR. Se non è ancora sul branch non è approvata. `verify --in-review`, per la pipeline della PR, la conta come `IN_REVIEW` e lo scrive nel report. Validità e scadenza seguono REQ-20.

REQ-21 — `maat attest <ID>` crea un'evidenza in stato `proposta`; non può produrre un'evidenza approvata.

REQ-22 — Il report indica per ogni evidenza scaduta il primo file (in ordine alfabetico) che l'ha invalidata.

### 4.8 Integrazione con gli agenti

REQ-23 — Il repository fornisce un frammento `AGENTS.md` e una skill che impongono all'agente: `lint` prima di implementare, `verify` prima di dichiarare completato, divieto di dichiarare completato con exit code diverso da 0.

REQ-27 — (F3) La skill indica Vulcan e Anubis solo se sono installati e il progetto è C#. In ogni altro caso il flusso è completo senza di loro: `lint`, implementazione, test, `verify`, senza errori né avvisi sulla loro assenza.

REQ-24 — (F3) Server MCP con strumenti in sola lettura: `lint`, `verify`, `status <ID>`.

## 5. Criteri di accettazione

AC-01 — Determinismo
Riferimenti: OBJ-01, REQ-16, REQ-17. Fase: F1.
Given: una fixture con spec, JUnit e commit fissati.
When: si esegue `verify` e `manifest` due volte in processi distinti.
Then: report JSON e manifest sono identici byte per byte; nessuna richiesta di rete.

AC-02 — Lint degli ID
Riferimenti: REQ-04, REQ-05, REQ-07, REQ-08. Fase: F1.
Given: una spec con un ID duplicato, un riferimento pendente, un ID fuori schema e un ID dentro un blocco di codice.
When: si esegue `maat lint`.
Then: tre `error` con codice, file e riga corretti; l'ID nel blocco di codice è ignorato; exit code 1.

AC-03 — Incoerenza di schema reale
Riferimenti: REQ-07. Fase: F1.
Given: la spec di Nexum esportata in Markdown, con schema `REQ-<sez>-<n>` configurato.
When: si esegue `maat lint`.
Then: ogni `REQ-0n` della sezione 1 è segnalato come fuori schema.

AC-04 — Calcolo degli stati
Riferimenti: REQ-10, REQ-11, REQ-13. Fase: F1.
Given: criteri coperti rispettivamente da: un test passato; un passato e un fallito; solo skipped; nessun test; un test passato ma testo con `DA_DETERMINARE`; una DEC approvata di esclusione.
When: si esegue `maat verify`.
Then: stati nell'ordine `SUPERATO (auto)`, `FALLITO`, `NON_ESEGUITO`, `NON_ESEGUITO`, `NON_ESEGUITO`, `NON_APPLICABILE`.

AC-05 — Gate ed exit code
Riferimenti: REQ-09, REQ-12, REQ-14, REQ-15, REQ-03. Fase: F1.
Given: criteri in F1 tutti superati e un criterio F2 non eseguito.
When: si esegue `verify --phase F1`, poi `verify --phase F2`, poi `verify` con un JUnit troncato.
Then: exit code 0, 1, 2.

AC-06 — Multi-framework
Riferimenti: OBJ-03, REQ-10. Fase: F1.
Given: JUnit XML reali prodotti da xUnit, pytest, Jest e Go per gli stessi criteri.
When: si esegue `verify` su ciascuno.
Then: stati identici in tutti e quattro i casi.

AC-07 — Diff del manifest
Riferimenti: REQ-17, REQ-18. Fase: F1.
Given: manifest versionato; si rimuove l'unico test che copre un criterio.
When: si esegue `maat manifest --check`.
Then: segnalazione del criterio scoperto e del test rimosso; exit code 1.

AC-19 — Test rinominato e test perso
Riferimenti: REQ-18. Fase: F1.
Given: manifest versionato con due test su un criterio; prima se ne rinomina uno, poi lo si rimuove.
When: si esegue `maat manifest --check` in entrambi i casi.
Then: nel primo la segnalazione dice rinominato o sostituito, nel secondo rimosso dalla copertura; exit code 1 in entrambi.

AC-20 — Risultati più vecchi dei test
Riferimenti: REQ-28, REQ-17. Fase: F1.
Given: risultati JUnit scritti prima dell'ultima modifica a un sorgente di test.
When: si esegue `maat manifest`, poi lo si ripete con risultati più recenti.
Then: il primo avvisa su stderr indicando il file di risultati e il sorgente, il secondo no; exit code 0 e manifest identico in entrambi.

AC-21 — Nessun verde senza criteri
Riferimenti: REQ-07, REQ-14, REQ-15. Fase: F1.
Given: una spec in cui Maat non riconosce criteri; una spec con criteri solo in F2.
When: si eseguono `lint` e `verify` sulla prima, `verify --phase F1` sulla seconda.
Then: sulla prima `lint` esce con 1 e `verify` con 2; sulla seconda il report segnala che il perimetro è vuoto.

AC-22 — Fase non configurata
Riferimenti: REQ-07, REQ-15. Fase: F1.
Given: un criterio con `Fase: F7` e fasi configurate F1 e F2.
When: si eseguono `lint` e `verify` senza `--phase`.
Then: `lint` segnala un `error` con file e riga ed esce con 1; `verify` esce con 2.

AC-23 — Avvisi di verify
Riferimenti: REQ-28, REQ-29. Fase: F1.
Given: risultati JUnit più vecchi della spec o dei sorgenti di test; un test che cita un criterio non definito.
When: si esegue `maat verify`.
Then: avviso su stderr nel primo caso, nota con l'ID nel report nel secondo; exit code invariato.

AC-24 — Opzioni fuori posto
Riferimenti: REQ-30. Fase: F1.
Given: un progetto valido.
When: si esegue `lint --in-review`, poi `verify F1`.
Then: exit code 2 con l'opzione o l'argomento nel messaggio.

AC-08 — Collaudo su sé stessa
Riferimenti: OBJ-02. Fase: F1.
Given: questa specifica e la suite di test di Maat.
When: CI esegue `maat lint` e `maat verify --phase F1` sul repository di Maat.
Then: exit code 0.

AC-12 — Convenzioni di nome dei test
Riferimenti: REQ-11, REQ-25. Fase: F1.
Given: un criterio `CL-16` e un test chiamato `CL16_rifiuta_input`.
When: si esegue `verify` senza e poi con `id_forms: ['{prefix}{rest}']`.
Then: senza, il criterio è `NON_ESEGUITO` e il report contiene una nota sull'ID senza trattino; con, è `SUPERATO (auto)`.

AC-13 — Configurazione e init
Riferimenti: REQ-01, REQ-02. Fase: F1.
Given: una cartella senza configurazione.
When: si esegue `maat init` due volte, poi con `--force`; si esegue `lint` con `--config` verso un altro percorso.
Then: exit code 0, 2, 0; il file creato è una configurazione valida; `--config` legge il percorso indicato.

AC-14 — Estrazione dei dati del criterio
Riferimenti: REQ-06. Fase: F1.
Given: criteri con e senza riga `Fase:`, con riferimenti e con un marcatore di soglia, nel testo e nel codice inline.
When: Maat legge la spec.
Then: fase, riferimenti e soglia indeterminata sono corretti; vale la fase di default dove manca; il marcatore nel codice inline è ignorato.

AC-15 — Eccezioni dichiarate a mano
Riferimenti: REQ-19. Fase: F1.
Given: un `maat.exceptions.yml` con ID, verifiche manuali e responsabili, e uno con una chiave non ammessa.
When: si esegue `maat manifest` su ciascuno.
Then: il primo finisce nel manifest; il secondo produce exit code 2 con la chiave indicata.

AC-09 — Evidenza manuale e scadenza
Riferimenti: REQ-20, REQ-22, DEC-06. Fase: F2.
Given: un'evidenza approvata con glob `deploy/**`.
When: un commit modifica `README.md`, poi un commit modifica `deploy/app.yml`.
Then: dopo il primo commit il criterio è `SUPERATO (manuale)`; dopo il secondo è `NON_ESEGUITO` e il report indica `deploy/app.yml`.

AC-10 — L'agente non si autoapprova
Riferimenti: REQ-21, DEC-05, DEC-09. Fase: F2.
Given: modalità `signed`; un'evidenza creata con `maat attest` e committata senza firma valida di un approvatore.
When: si esegue `maat verify`.
Then: il criterio non è `SUPERATO`; il report indica l'evidenza come non approvata.

AC-17 — Approvazione con la PR
Riferimenti: REQ-26, DEC-11. Fase: F2.
Given: modalità `review` con branch `main`; un'evidenza committata su un altro branch.
When: si esegue `verify`, poi `verify --in-review`, poi `verify` dopo il merge su `main`.
Then: exit code 1 con evidenza `NON_APPROVATA`; 0 con evidenza `IN_REVIEW`; 0 con evidenza `VALIDA`.

AC-11 — Contratto con l'agente
Riferimenti: REQ-23, OBJ-03. Fase: F3.
Given: frammento `AGENTS.md` e skill installati in Claude Code, OpenCode e Copilot.
When: si chiede all'agente di implementare un requisito con un test volutamente rosso.
Then: l'agente esegue `verify` e non dichiara il lavoro completato.
Evidenza: manuale, una trascrizione per agente.

AC-16 — Server MCP in sola lettura
Riferimenti: REQ-24. Fase: F3.
Given: un progetto con spec, risultati JUnit ed evidenze.
When: un client MCP chiama `lint`, `verify` e `status <ID>`.
Then: gli esiti coincidono con quelli della CLI e nessun file del progetto è modificato.

AC-18 — Vulcan e Anubis facoltativi
Riferimenti: REQ-27, DEC-10, OBJ-03. Fase: F3.
Given: un progetto C# con Vulcan e Anubis installati, un progetto C# senza, un progetto non C# con entrambi installati.
When: l'agente segue la skill di Maat per implementare un requisito.
Then: Vulcan e Anubis sono usati solo nel primo caso; negli altri due il flusso arriva a `verify` senza errori né avvisi sulla loro assenza.
Evidenza: manuale, una trascrizione per caso.

## 6. Fasi

| Fase | Contenuto |
|------|-----------|
| F1 | Configurazione, parsing, lint, lettura JUnit, verify, manifest, frammento AGENTS.md. |
| F2 | Evidenze manuali, approvazione, scadenza per ambito. |
| F3 | Skill per gli agenti, server MCP, integrazione facoltativa con Vulcan e Anubis (DEC-10). |
| F4 | Eval sul comportamento dell'agente (fuori dal nucleo, DEC-01). |
