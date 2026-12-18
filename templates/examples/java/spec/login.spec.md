# Login

OBJ-01 — Solo utenti validi accedono.

REQ-01 — Il login rifiuta credenziali non valide. Riferimenti: OBJ-01.

AC-01 — Password vuota
Riferimenti: REQ-01. Fase: F1.
Given: un utente registrato.
When: tenta il login con password vuota.
Then: il login è rifiutato.

AC-02 — Password errata
Riferimenti: REQ-01. Fase: F1.
Given: un utente registrato.
When: tenta il login con una password sbagliata.
Then: il login è rifiutato.
