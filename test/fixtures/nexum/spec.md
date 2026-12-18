# Estratto della specifica Nexum (fixture per AC-03)

Estratto testuale, convertito a mano in Markdown, della "Specifica evolutiva di Nexum". Usato solo come fixture.

## 1.3 Requisiti obbligatori del service desk

REQ-01 — Identità e accesso: distinzione tra personale interno e contatti clienti, associazione delle richieste all'organizzazione cliente e autorizzazioni per consultazione e modifica; regole nella sezione 6.

REQ-02 — Canali: ingresso e uscita e-mail, portale clienti, risposte pubbliche e note interne; comportamento nelle sezioni 7–8.

REQ-03 — Operatività: code agenti, priorità, assegnazione e gestione dei casi senza assegnatario disponibile; regole nella sezione 9.

REQ-04 — Livelli di servizio: misurazione dei tempi, calendari, pause ed escalation; calcoli nella sezione 10.

REQ-05 — Misurabilità: dashboard con volume richieste, backlog, prima risposta, risoluzione e rispetto SLA; formule nella sezione 16.

REQ-06 — Governo e operabilità: audit, attivazione controllata, migrazione e recupero dagli errori; requisiti nelle sezioni 17 e 19–21.

## 1.4 Conservazione delle capacità esistenti

REQ-07 — Compatibilità funzionale: nessuna capacità confermata dalla verifica della sezione 2 può essere rimossa o resa inutilizzabile senza una decisione esplicita nella sezione 3.

REQ-08 — Regressione: il 100% dei test della suite di regressione approvata deve superare l'esecuzione sul candidato al rilascio.

REQ-09 — Conservazione dei dati: la riconciliazione prevista dalla sezione 20 deve rilevare zero perdite non autorizzate di dati o relazioni.

REQ-10 — Coesistenza: l'abilitazione del service desk non deve obbligare tutti i progetti ad adottarne portale, SLA o processi ITSM. Deve essere verificato un progetto esistente con tali funzionalità disabilitate.

## 22.1 Identificazione e tracciabilità

Ogni requisito verificabile delle sezioni 1–21 deve avere un identificativo stabile REQ-<sezione>-<progressivo>. Se assente nel testo, registrarlo in un manifest versionato senza modificarne il contenuto.

## 23.2 Scenari di accettazione

AC-23-01 — Perimetro, baseline e compatibilità architetturale
Riferimenti: REQ-07, REQ-08, REQ-10. Fase: F1.
Given: baseline e inventario verificati, con perimetro della fase approvato.
When: si installa la build candidata e si eseguono i percorsi inclusi nel perimetro.
Then: il 100% dei percorsi obbligatori è disponibile senza dipendenze escluse o tecnologie non approvate.
