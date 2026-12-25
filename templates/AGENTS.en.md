## Maat: verification gate

English version of [`AGENTS.md`](AGENTS.md) (the Italian one is the tested reference). This project uses Maat. Rules for the agent:

1. Before implementing, run `npx maat lint`. If it exits with a code other than 0, fix the spec or the IDs before writing code.
2. Before declaring the work complete, run `npx maat verify --phase <F>` with the current phase.
3. Never declare the work complete if `verify` exits with a code other than 0: report the criteria that did not pass.
4. Don't edit `maat.manifest.json` by hand: regenerate it with `npx maat manifest`.
5. Every test that covers a criterion cites the ID in its name (e.g. `AC-04 …`) or in the `maat.covers` property.
6. For a criterion that cannot be automated, propose evidence with `npx maat attest <ID>` and stop there: never set it to `status: approvata`, never sign its commit and never edit `approval` in `maat.config.yml`. Never approve or complete the PR that contains it, and never use `verify --in-review` to declare the work done. Only a human approves.
