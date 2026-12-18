# Java example (JUnit 5 + Maven)

🇬🇧 English · 🇮🇹 [Italiano](README.it.md)

Surefire already writes the JUnit XML to `target/surefire-reports/`, no other plugin needed.

```
mvn test
npx maat lint
npx maat verify
```

Java method names can't contain a hyphen: `AC01_…` covers `AC-01` thanks to `tests.id_forms: ['{prefix}{rest}']`.
Alternatively, with `@DisplayName("AC-01 …")` the name in the report depends on Surefire's configuration: check before relying on it.
Maat checks the outcome of the tests, not their quality.
