# Esempio .NET (xUnit)

🇬🇧 [English](README.md) · 🇮🇹 Italiano

Aggiungi al progetto di test il pacchetto `JunitXml.TestLogger`, poi:

```
dotnet test --logger "junit;LogFilePath=../test-results/junit.xml"
npx maat lint
npx maat verify
```

I nomi dei metodi C# non possono contenere il trattino: `AC01_…` copre `AC-01` grazie a `tests.id_forms: ['{prefix}{rest}']`.
In alternativa usa la property `maat.covers` (se il logger la espone).
Attenzione: un test che cita un ID ma asserisce il vuoto risulterebbe comunque coperto. Maat verifica l'esito, non la qualità del test.
