#!/usr/bin/env node
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { DEFAULT_CONFIG_FILE, initConfig } from "./config.js";
import { MaatError } from "./errors.js";
import { attest, loadEvidence } from "./evidence.js";
import { buildAliasMatcher } from "./ids.js";
import { isCriterion } from "./spec/model.js";
import { parseJunit, type TestResult } from "./junit.js";
import { formatFinding, lint, lintExitCode } from "./lint.js";
import { buildManifest, checkManifest, readManifest, writeManifest, MANIFEST_FILE } from "./manifest.js";
import { expandGlobs, loadProject, readText, staleResultsWarning, type Project } from "./project.js";
import { renderJson } from "./report/json.js";
import { renderMarkdown } from "./report/markdown.js";
import { verify, verifyExitCode } from "./verify.js";

export interface Io {
  stdout: (s: string) => void;
  stderr: (s: string) => void;
  cwd: string;
}

const USAGE = `Uso: maat <comando> [opzioni]

Comandi:
  init [--force]                       crea maat.config.yml
  lint                                 controlli statici sugli ID della spec
  verify [--phase F] [--format md|json] [--out file] [--in-review]
                                       calcola gli stati dai risultati JUnit e dalle evidenze
                                       (--in-review: nella pipeline della PR, modalità review)
  manifest [--check]                   genera o confronta maat.manifest.json
  attest ID [--build --configuration --dataset --at --expected --actual testo]
            [--log rif]... [--scope glob]...
                                       propone un'evidenza manuale legata a HEAD

Opzioni globali: --config <file>, --help, --version
Exit code: 0 ok, 1 gate/lint/check non superato, 2 configurazione, input o uso errato.
`;

const ATTEST_OPTIONS = ["build", "configuration", "dataset", "at", "expected", "actual", "log", "scope"];
const COMMANDS = new Map<string, { options: readonly string[]; args: number }>([
  ["init", { options: ["force"], args: 0 }],
  ["lint", { options: [], args: 0 }],
  ["verify", { options: ["phase", "format", "out", "in-review"], args: 0 }],
  ["manifest", { options: ["check"], args: 0 }],
  ["attest", { options: ATTEST_OPTIONS, args: 1 }],
]);

function checkUsage(command: string, options: readonly string[], args: readonly string[]): void {
  const spec = COMMANDS.get(command);
  if (!spec) throw new MaatError(`comando sconosciuto: ${command}\n\n${USAGE}`, 2);
  const option = options.find((o) => o !== "config" && !spec.options.includes(o));
  if (option !== undefined) throw new MaatError(`uso errato: --${option} non vale per ${command}`, 2);
  const extra = args[spec.args];
  if (extra !== undefined) throw new MaatError(`uso errato: ${extra} è un argomento in più per ${command}`, 2);
}

function packageVersion(): string {
  const text = readFileSync(new URL("../package.json", import.meta.url), "utf8");
  return (JSON.parse(text) as { version: string }).version;
}

async function loadResults(project: Project): Promise<TestResult[]> {
  const { config } = project;
  if (config.junit.length === 0) {
    throw new MaatError("config: results.junit: obbligatorio per questo comando", 2);
  }
  const files = await expandGlobs(config.root, config.junit);
  const criterionPrefixes = config.prefixes.filter((p) => p.role === "criterion").map((p) => p.name);
  const aliases = buildAliasMatcher(
    project.spec.definitions.filter(isCriterion).map((d) => d.id),
    config.testIdForms,
  );
  return files.flatMap((f) => parseJunit(readText(config.root, f), f, criterionPrefixes, aliases));
}

export async function run(argv: readonly string[], io: Io): Promise<number> {
  try {
    const { values, positionals } = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        config: { type: "string" },
        force: { type: "boolean" },
        phase: { type: "string" },
        format: { type: "string" },
        out: { type: "string" },
        check: { type: "boolean" },
        "in-review": { type: "boolean" },
        build: { type: "string" },
        configuration: { type: "string" },
        dataset: { type: "string" },
        at: { type: "string" },
        expected: { type: "string" },
        actual: { type: "string" },
        log: { type: "string", multiple: true },
        scope: { type: "string", multiple: true },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean" },
      },
    });
    const command = positionals[0];
    if (values.version) {
      io.stdout(`${packageVersion()}\n`);
      return 0;
    }
    if (values.help || command === undefined) {
      (values.help ? io.stdout : io.stderr)(USAGE);
      return values.help ? 0 : 2;
    }
    checkUsage(command, Object.keys(values), positionals.slice(1));
    const configPath = resolve(io.cwd, values.config ?? DEFAULT_CONFIG_FILE);

    switch (command) {
      case "init": {
        initConfig(configPath, values.force === true);
        io.stdout(`creato ${values.config ?? DEFAULT_CONFIG_FILE}\n`);
        return 0;
      }
      case "lint": {
        const project = await loadProject(configPath);
        const sources = await expandGlobs(project.config.root, project.config.testSources);
        const texts = sources.map((f) => readText(project.config.root, f));
        const findings = lint(project.spec, project.config, project.exceptions, texts, project.phases);
        for (const f of findings) io.stdout(`${formatFinding(f)}\n`);
        return lintExitCode(findings);
      }
      case "verify": {
        const format = values.format ?? "md";
        if (format !== "md" && format !== "json") throw new MaatError(`--format ${format}: ammessi md, json`, 2);
        const project = await loadProject(configPath);
        const results = await loadResults(project);
        const report = verify(project.spec, results, project.phases, {
          phase: values.phase,
          evidence: loadEvidence(project.config, project.spec, values["in-review"]),
          approval: project.config.approval,
          declaredIds: project.exceptions.ids.map((e) => e.id),
        });
        const { specs, testSources } = project.config;
        const stale = await staleResultsWarning(project.config, [...specs, ...testSources], "report");
        if (stale) io.stderr(`maat: attenzione: ${stale}\n`);
        const text = format === "json" ? renderJson(report) : renderMarkdown(report);
        if (values.out) writeFileSync(resolve(io.cwd, values.out), text, "utf8");
        else io.stdout(text);
        return verifyExitCode(report);
      }
      case "manifest": {
        const project = await loadProject(configPath);
        const results = await loadResults(project);
        const current = buildManifest(project.spec, results, project.exceptions);
        const stale = await staleResultsWarning(project.config, project.config.testSources, "manifest");
        if (stale) io.stderr(`maat: attenzione: ${stale}\n`);
        if (values.check) {
          const findings = checkManifest(readManifest(project.config.root), current);
          for (const f of findings) io.stdout(`${MANIFEST_FILE}: ${f}\n`);
          return findings.length > 0 ? 1 : 0;
        }
        writeManifest(project.config.root, current);
        io.stdout(`scritto ${join(MANIFEST_FILE)}\n`);
        return 0;
      }
      case "attest": {
        const id = positionals[1];
        if (id === undefined) throw new MaatError("attest: manca l'ID del criterio", 2);
        const project = await loadProject(configPath);
        const { build, configuration, dataset, at, expected, actual, log = [], scope = [] } = values;
        const made = attest(project.config, project.spec, id, {
          ...Object.fromEntries(
            Object.entries({ build, configuration, dataset, performed_at: at, expected, actual }).filter(([, v]) => v !== undefined),
          ),
          logs: log,
          scope,
        });
        io.stdout(`creata ${made.file} (stato: proposta)\n`);
        if (made.missing.length > 0) io.stdout(`da compilare: ${made.missing.join(", ")}\n`);
        if (made.dirty) io.stderr("maat: attenzione: ci sono modifiche non committate, l'evidenza attesta solo HEAD\n");
        return 0;
      }
      default:
        throw new MaatError(`comando sconosciuto: ${command}\n\n${USAGE}`, 2);
    }
  } catch (e) {
    if (process.env["MAAT_DEBUG"] === "1" && e instanceof Error) io.stderr(`${e.stack ?? e.message}\n`);
    if (e instanceof MaatError) {
      io.stderr(`maat: ${e.message}\n`);
      return e.exitCode;
    }
    if (e instanceof TypeError && (e as NodeJS.ErrnoException).code?.startsWith("ERR_PARSE_ARGS")) {
      io.stderr(`maat: uso errato: ${e.message}\n`);
      return 2;
    }
    io.stderr(`maat: errore interno: ${e instanceof Error ? e.message : String(e)}\n`);
    return 2;
  }
}

function isMain(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href;
  } catch {
    return false;
  }
}

if (isMain()) {
  process.exitCode = await run(process.argv.slice(2), {
    stdout: (s) => void process.stdout.write(s),
    stderr: (s) => void process.stderr.write(s),
    cwd: process.cwd(),
  });
}
