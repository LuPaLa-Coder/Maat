# TypeScript example (vitest)

🇬🇧 English · 🇮🇹 [Italiano](README.it.md)

```
npx vitest run --reporter=junit --outputFile=test-results/junit.xml
npx maat lint
npx maat verify
```

IDs go in the test name (`AC-01 …`). With vitest's `--reporter=junit` the testcase name contains the test title, so that is enough.
