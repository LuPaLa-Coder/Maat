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

Maat never goes green on nothing:
- if it recognises no criteria in the spec, `lint` exits with 1 and `verify` with 2;
- the same happens if a criterion has a `Fase:` (phase) missing from the configured `phases`: add it to `maat.config.yml` or fix the spec;
- `verify` warns, without changing the exit code, if test results are older than the spec or the tests, and if a test cites a criterion that doesn't exist.

If your tests cite IDs without the hyphen (`CL16_…` for `CL-16`), there's no need to rename them: under `tests` in `maat.config.yml` add `id_forms: ['{prefix}{rest}']`. If some tests cite hyphenless IDs that cover nothing, `verify` reports it with a note.

The snippet to paste into a project's `AGENTS.md` is in [`templates/AGENTS.md`](templates/AGENTS.md) ([English version](templates/AGENTS.en.md)).

## Manual evidence

Some criteria cannot be checked by any test: "the staging deployment responds", "the printout is readable". For these you write a piece of **evidence**, a file stating what was checked and with what result, and a person approves it.

**The approval is the pull request approval. No keys, no signatures**, and it works the same way on Windows, macOS and Linux, with GitHub and Azure DevOps.

### How it works

**1. Propose the evidence**, by hand or through the agent, on a working branch:

```
maat attest AC-07 --build 1.4.0 --configuration staging --dataset demo \
  --at 2026-01-15T10:30:00Z --expected "200" --actual "200" \
  --log logs/run.txt --scope 'deploy/**'
```

Maat creates a file in `.maat/evidence/`, tied to the current commit. `--scope` lists the files the check depends on. If a field is missing Maat says so: open the file and fill it in.

**2. Commit it and open the PR** to `main`. Leave `status: proposta` (proposed) as it is.

**3. The people in charge read the file in the PR and press *Approve*.**

**4. Complete the PR.** From then on `maat verify` reports the criterion as `SUPERATO (manuale)`, i.e. passed manually.

### Configuration

This is the default, already in the file created by `maat init`:

```yaml
approval:
  mode: review
  branch: main     # your protected branch
```

If your file says `mode: signed` because an earlier version created it, replace the `approval` block with this one.

### Branch policies (set once)

Maat treats whatever reached `origin/main` as approved: the policies are what guarantee it only gets there with a person's consent. **Without policies the approval is worth nothing.**

| Rule | Azure DevOps (*Branch policies*) | GitHub (*Rulesets*) |
|------|----------------------------------|---------------------|
| PRs only, with N approvals | *Require a minimum number of reviewers* | *Require a pull request before merging* |
| PR authors cannot approve themselves | *Allow requestors to approve their own changes* turned off | already the case |
| New push resets votes | *Reset all approval votes* | *Dismiss stale pull request approvals* |
| Fixed reviewers on `.maat/evidence/` and `maat.config.yml` | *Automatically included reviewers* with a path filter | `CODEOWNERS` and *Require review from Code Owners* |
| Maat is mandatory | *Build validation* | *Require status checks to pass* |

Several approvers? N decides whether one is enough or more are needed. The agent must not be able to approve with a person's account.

### Pipeline

Add `--in-review` in the PR pipeline: the evidence is not on `main` yet, so it counts as `IN_REVIEW`, waiting for approval, and the check can pass. Don't use the option anywhere else. The full git history is always required.

Azure DevOps:

```yaml
steps:
  - checkout: self
    fetchDepth: 0
  - task: UseNode@1
    inputs: { version: '22.x' }
  # your tests here, producing the JUnit XML
  - ${{ if eq(variables['Build.Reason'], 'PullRequest') }}:
    - script: npx --yes github:LuPaLa-Coder/Maat verify --phase F1 --in-review
  - ${{ else }}:
    - script: npx --yes github:LuPaLa-Coder/Maat verify --phase F1
```

GitHub Actions:

```yaml
steps:
  - uses: actions/checkout@v7
    with: { fetch-depth: 0 }
  - uses: actions/setup-node@v7
    with: { node-version: 22 }
  # your tests here, producing the JUnit XML
  - run: npx --yes github:LuPaLa-Coder/Maat verify --phase F1 ${{ github.event_name == 'pull_request' && '--in-review' || '' }}
```

### When it expires

Evidence expires when a file matching the `scope` globs changes; without `scope`, on any file change. Then repeat the check and propose new evidence. Globs follow git pathspec syntax, no braces.

| State in the report | What to do |
|---------------------|------------|
| `VALIDA` (valid) | Nothing. |
| `IN_REVIEW` | Read the file and approve the PR. |
| `NON_APPROVATA` (not approved) | Get it onto `main` with an approved PR. If it is already there, run `git fetch`. |
| `SCADUTA` (expired) | Repeat the check: the report names the file that changed. |
| `NON_VALIDA` (invalid) | Fix what the reason says: missing field, shallow clone, missing commit. |

**If you close PRs with squash or rebase**, create the evidence after the code is already on `main`, in a separate PR: otherwise the commit it is tied to disappears from history and it becomes `NON_VALIDA`.

### Alternative: signed commits (`mode: signed`)

Only for those who already use signing keys and don't want to depend on branch policies. Everyone else can skip this part.

**Why a signature.** Anyone, agents included, can write any name and email on a commit. A signature is made with a private key protected by a passphrase: if it is valid, the owner of that key approved.

**One-time setup.** Create a dedicated key and tell git to use it in this repository:

```
ssh-keygen -t ed25519 -f ~/.ssh/maat_signing       # choose a passphrase
git config gpg.format ssh
git config user.signingkey ~/.ssh/maat_signing
ssh-keygen -lf ~/.ssh/maat_signing.pub             # prints the SHA256:… fingerprint
```

Then put the fingerprint in `maat.config.yml` and commit it:

```yaml
approval:
  mode: signed
  approvers: ['SHA256:…']
```

**Each approval.** Review the file, change `status: proposta` to `status: approvata` (approved) and sign the commit (git asks for the passphrase):

```
git add .maat/evidence
git commit -S -m "Approve evidence AC-07"
maat verify        # AC-07 becomes SUPERATO (manuale), i.e. passed manually
```

Good to know:
- the agent must not be able to use the key: protect it with a passphrase or a hardware key, and don't load it into `ssh-agent`, which would sign without asking;
- one approver's signature is enough; whoever can edit `maat.config.yml` can add themselves to the list, so protect that file with code review;
- for GPG signatures, CI needs the public key imported; squash and rebase lose signatures;
- `mode: author` only checks the author's email, which an agent can use: the report says so.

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
