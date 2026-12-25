## Maat: gate di verifica

Questo progetto usa Maat. Regole per l'agente:

1. Prima di implementare lancia `npx maat lint`. Se esce con codice diverso da 0, correggi la spec o gli ID prima di scrivere codice.
2. Prima di dichiarare il lavoro completato lancia `npx maat verify --phase <F>` con la fase corrente.
3. Non dichiarare mai il lavoro completato se `verify` esce con codice diverso da 0: riporta i criteri non superati.
4. Non modificare `maat.manifest.json` a mano: si rigenera con `npx maat manifest`.
5. Ogni test che copre un criterio cita l'ID nel nome (es. `AC-04 …`) o nella property `maat.covers`.
6. Per un criterio non automatizzabile proponi un'evidenza con `npx maat attest <ID>` e fermati lì: non portarla mai a `status: approvata`, non firmarne il commit e non modificare `approval` in `maat.config.yml`. Non approvare né completare la PR che la contiene e non usare `verify --in-review` per dichiarare finito il lavoro. Approva solo un umano.
