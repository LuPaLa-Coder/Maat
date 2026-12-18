import { XMLParser, XMLValidator } from "fast-xml-parser";
import { MaatError } from "./errors.js";
import { buildIdMatcher, type AliasMatcher } from "./ids.js";

export type TestStatus = "passed" | "failed" | "skipped";

export interface TestResult {
  /** `classname::name` */
  id: string;
  suite: string;
  classname: string;
  name: string;
  file: string | undefined;
  status: TestStatus;
  /** ID di criterio ricavati da name e maat.covers. */
  covers: string[];
}

type Node = Record<string, unknown>;

const ARRAY_TAGS = new Set(["testsuite", "testcase", "property", "properties", "failure", "error", "skipped"]);

function isNode(v: unknown): v is Node {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function nodes(v: unknown): Node[] {
  return Array.isArray(v) ? v.filter(isNode) : isNode(v) ? [v] : [];
}

function attr(n: Node, name: string): string | undefined {
  const v = n[`@_${name}`];
  return typeof v === "string" ? v : undefined;
}

function present(v: unknown): boolean {
  return Array.isArray(v) ? v.length > 0 : v !== undefined;
}

export function parseJunit(
  xml: string,
  label: string,
  criterionPrefixes: readonly string[],
  aliases?: AliasMatcher,
): TestResult[] {
  const text = xml.replace(/^\uFEFF/, "");
  const valid = XMLValidator.validate(text);
  if (valid !== true) {
    throw new MaatError(`${label}: XML non valido: ${valid.err.msg} (riga ${valid.err.line})`, 2);
  }
  const parsed: unknown = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    parseTagValue: false,
    parseAttributeValue: false,
    isArray: (name) => ARRAY_TAGS.has(name),
  }).parse(text);
  const roots = isNode(parsed) ? Object.keys(parsed).filter((k) => !k.startsWith("?")) : [];
  const rootName = roots[0];
  if (roots.length !== 1 || (rootName !== "testsuites" && rootName !== "testsuite")) {
    throw new MaatError(`${label}: radice XML inattesa <${roots.join(", ") || "vuota"}>, attesa <testsuites> o <testsuite>`, 2);
  }

  const matcher = buildIdMatcher(criterionPrefixes);
  const results: TestResult[] = [];

  const walkSuite = (suite: Node, inheritedFile: string | undefined): void => {
    const suiteName = attr(suite, "name") ?? "";
    const suiteFile = attr(suite, "file") ?? inheritedFile;
    for (const tc of nodes(suite["testcase"])) {
      const name = attr(tc, "name") ?? "";
      const classname = attr(tc, "classname") ?? "";
      const status: TestStatus =
        present(tc["failure"]) || present(tc["error"]) ? "failed" : present(tc["skipped"]) ? "skipped" : "passed";
      const covers = new Set(matcher.find(name).map((t) => t.id));
      for (const id of aliases?.find(name) ?? []) covers.add(id);
      for (const props of nodes(tc["properties"])) {
        for (const p of nodes(props["property"])) {
          if (attr(p, "name") !== "maat.covers") continue;
          const value = attr(p, "value") ?? (typeof p["#text"] === "string" ? p["#text"] : "");
          for (const part of value.split(",")) for (const t of matcher.find(part.trim())) covers.add(t.id);
        }
      }
      results.push({
        id: `${classname}::${name}`,
        suite: suiteName,
        classname,
        name,
        file: attr(tc, "file") ?? suiteFile,
        status,
        covers: [...covers].sort(),
      });
    }
    for (const child of nodes(suite["testsuite"])) walkSuite(child, suiteFile);
  };

  const root = (parsed as Node)[rootName];
  if (rootName === "testsuite") for (const s of nodes(root)) walkSuite(s, undefined);
  else for (const s of nodes(root)) for (const child of nodes(s["testsuite"])) walkSuite(child, undefined);
  return results;
}
