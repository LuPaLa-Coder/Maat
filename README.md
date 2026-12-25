# Maat

🇬🇧 English · 🇮🇹 [Italiano](README.it.md)

A deterministic gate for SDD (spec-driven development) + EDD (eval-driven development): it checks that every acceptance criterion in a spec is covered by tests that ran and passed, or by manual evidence approved by a human. It works with any coding agent and any test framework that produces JUnit XML.

## Language-independent

Maat doesn't read your code: it reads the spec in Markdown and the results in JUnit XML. The project's language, the test framework and the coding agent don't matter. Tests only need to produce JUnit XML and cite the criterion IDs. Ready-made examples for TypeScript, .NET and Java are in [`templates/examples/`](templates/examples/).

## Why the name

Maat is the Egyptian goddess of truth and order. In the judgment of the dead, the deceased's heart was weighed against her feather: if it was heavier, the verdict was negative. Here the heart is the coding agent's "I'm done", and the feather is the evidence (tests that ran and passed, human approvals). No trust on someone's word: either the scale balances or the gate stays red.

Status: phases F1 (config, parsing, lint, JUnit, verify, manifest) and F2 (manual evidence) implemented. Agent skill and MCP server (F3) are not there yet. The spec is in [`spec/maat.spec.md`](spec/maat.spec.md) (Italian only). CLI output is currently in Italian.

```
maat init        # creates maat.config.yml
maat lint        # static checks on the spec IDs
maat verify      # computes statuses from JUnit results and evidence; exit 1 if the gate is red
maat manifest    # generates or compares maat.manifest.json
maat attest ID   # proposes manual evidence tied to HEAD
```

## Install and use

Requires Node ≥ 22. From the repository:

```
npm install
npm run build
node dist/cli.js lint        # or, with the bin linked: npx maat lint
```

Exit codes: 0 ok · 1 gate/lint/check failed · 2 wrong configuration, input or usage.
`maat verify --phase F1 --format json --out report.json` writes the JSON report. A test covers a criterion if the ID appears in the testcase name or in the `maat.covers` property of the JUnit XML.

If your tests cite IDs without the hyphen (`CL16_…` for `CL-16`), there's no need to rename them: under `tests` in `maat.config.yml` add `id_forms: ['{prefix}{rest}']`. If some tests cite hyphenless IDs that cover nothing, `verify` reports it with a note.

The snippet to paste into a project's `AGENTS.md` is in [`templates/AGENTS.md`](templates/AGENTS.md) ([English version](templates/AGENTS.en.md)).

## Manual evidence

For criteria no test can cover. Anyone, agents included, can propose it:

```
maat attest AC-07 --build 1.4.0 --configuration staging --dataset demo \
  --at 2026-01-15T10:30:00Z --expected "200" --actual "200" \
  --log logs/run.txt --scope 'deploy/**'
```

The file is created in `.maat/evidence/` with `status: proposta` (proposed). To approve it, a human reviews it, sets `status: approvata` (approved) and commits it with their own signature (`git commit -S`). The key fingerprint goes in `approval.approvers`; for SSH, `ssh-keygen -lf key.pub` prints it.

Evidence expires when a file matching the `scope` globs changes (git pathspec glob syntax, no braces); without `scope` it expires on any file change. The report lists every piece of evidence with its state and reason.

Good to know:
- the agent must not be able to use the approver's key: protect it with a passphrase or a hardware key;
- whoever can edit `maat.config.yml` can add themselves as an approver: protect that file with code review;
- CI needs the full history (`fetch-depth: 0`) and, for GPG signatures, the public key imported; squash and rebase rewrite commits and invalidate evidence;
- `approval.mode: author` only checks the author's email, which an agent can use: the report says so.

## Using it on an existing project, with a coding agent

Paste this text into the coding agent (Claude Code, Copilot, OpenCode, others) inside the project to verify:

````
Set up and run Maat (deterministic spec→test gate) on this project. Maat is used with `npx github:LuPaLa-Coder/Maat <command>` (Node >= 22 required). Don't commit and don't change tests to make them pass.

1. Find the spec: the .md file with the most ID definitions (e.g. `AC-XX-01 — Title` in a heading, paragraph or first table cell). Maat ignores IDs in backticks and in code blocks: if the definitions are in backticks, tell me before going on.
2. Run `npx github:LuPaLa-Coder/Maat init`, then adapt `maat.config.yml`: `specs` on the file found, `prefixes` with the prefixes actually used (AC = criterion, REQ = requirement, DEC = decision, OBJ = objective) and a regex pattern the whole ID must match, `phases` from the "Fase:" lines of the spec (otherwise [F1]), `tests.sources` on the test folders, `results.junit` on where tests write the XML.
3. Make the tests produce a JUnit XML: for .NET add the `JunitXml.TestLogger` package to the test projects and run `dotnet test --logger "junit;LogFilePath=$PWD/TestResults/{assembly}.xml"`; for other stacks use the framework's JUnit reporter. A test covers a criterion if the ID is in the testcase name or in the `maat.covers` property.
4. Run in order: `npx github:LuPaLa-Coder/Maat lint`, the tests, `npx github:LuPaLa-Coder/Maat verify --phase <last phase>`, `npx github:LuPaLa-Coder/Maat manifest`.
5. Report back: the config written, files changed, lint output (errors and warnings), the verify table with statuses, and which criteria have no tests. Don't declare the work complete if any exit code is not 0: list what is missing.
````

For the standing rule (lint before implementing, verify before declaring done) paste [`templates/AGENTS.md`](templates/AGENTS.md) into the project's `AGENTS.md`.

Full check: `npm run selfcheck` (build, tests, `maat lint`, `maat verify --phase F2`, `maat manifest --check`).

License: Apache-2.0 (see [`LICENSE`](LICENSE)).
