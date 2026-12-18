# Esempio Java (JUnit 5 + Maven)

🇬🇧 [English](README.md) · 🇮🇹 Italiano

Surefire scrive già il JUnit XML in `target/surefire-reports/`, non serve altro plugin.

```
mvn test
npx maat lint
npx maat verify
```

I nomi dei metodi Java non possono contenere il trattino: `AC01_…` copre `AC-01` grazie a `tests.id_forms: ['{prefix}{rest}']`.
In alternativa, con `@DisplayName("AC-01 …")` il nome nel report dipende dalla configurazione di Surefire: verifica prima di affidartici.
Maat verifica l'esito dei test, non la loro qualità.
