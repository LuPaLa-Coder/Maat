# .NET example (xUnit)

🇬🇧 English · 🇮🇹 [Italiano](README.it.md)

Add the `JunitXml.TestLogger` package to the test project, then:

```
dotnet test --logger "junit;LogFilePath=../test-results/junit.xml"
npx maat lint
npx maat verify
```

C# method names can't contain a hyphen: `AC01_…` covers `AC-01` thanks to `tests.id_forms: ['{prefix}{rest}']`.
Alternatively use the `maat.covers` property (if the logger exposes it).
Beware: a test that cites an ID but asserts nothing would still count as covered. Maat checks the outcome, not the quality of the test.
