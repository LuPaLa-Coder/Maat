# Esempio TypeScript (vitest)

🇬🇧 [English](README.md) · 🇮🇹 Italiano

```
npx vitest run --reporter=junit --outputFile=test-results/junit.xml
npx maat lint
npx maat verify
```

Gli ID stanno nel nome del test (`AC-01 …`). Con vitest `--reporter=junit` il nome del testcase contiene il titolo del test, quindi basta.
