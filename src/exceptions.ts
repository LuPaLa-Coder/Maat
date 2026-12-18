import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { MaatError } from "./errors.js";

export const EXCEPTIONS_FILE = "maat.exceptions.yml";

export interface Exceptions {
  ids: { id: string; description?: string }[];
  manual: { id: string; reason?: string }[];
  owners: Record<string, string>;
}

export const EMPTY_EXCEPTIONS: Exceptions = { ids: [], manual: [], owners: {} };

type Obj = Record<string, unknown>;

function fail(key: string, reason: string): never {
  throw new MaatError(`${EXCEPTIONS_FILE}: ${key}: ${reason}`, 2);
}

function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function entries(v: unknown, key: string, extra: string): { id: string; extra?: string }[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) fail(key, "deve essere una lista");
  return v.map((item, i) => {
    if (!isObj(item)) fail(`${key}[${i}]`, `deve essere { id, ${extra} }`);
    for (const k of Object.keys(item)) if (k !== "id" && k !== extra) fail(`${key}[${i}].${k}`, "chiave sconosciuta");
    const id = item["id"];
    if (typeof id !== "string" || id.length === 0) fail(`${key}[${i}].id`, "obbligatorio");
    const e = item[extra];
    if (e !== undefined && typeof e !== "string") fail(`${key}[${i}].${extra}`, "deve essere una stringa");
    return e === undefined ? { id } : { id, extra: e };
  });
}

export function parseExceptions(text: string): Exceptions {
  let raw: unknown;
  try {
    raw = parse(text);
  } catch (e) {
    fail("-", `YAML non valido (${e instanceof Error ? e.message.split("\n")[0] : String(e)})`);
  }
  if (raw === null || raw === undefined) return { ids: [], manual: [], owners: {} };
  if (!isObj(raw)) fail("-", "il documento deve essere una mappa");
  for (const k of Object.keys(raw)) if (!["ids", "manual", "owners"].includes(k)) fail(k, "chiave sconosciuta");

  const ids = entries(raw["ids"], "ids", "description").map((e) =>
    e.extra === undefined ? { id: e.id } : { id: e.id, description: e.extra },
  );
  const manual = entries(raw["manual"], "manual", "reason").map((e) =>
    e.extra === undefined ? { id: e.id } : { id: e.id, reason: e.extra },
  );
  const owners: Record<string, string> = {};
  const rawOwners = raw["owners"];
  if (rawOwners !== undefined && rawOwners !== null) {
    if (!isObj(rawOwners)) fail("owners", "deve essere una mappa ID → nome");
    for (const k of Object.keys(rawOwners).sort()) {
      const v = rawOwners[k];
      if (typeof v !== "string") fail(`owners.${k}`, "deve essere una stringa");
      owners[k] = v;
    }
  }
  const byId = <T extends { id: string }>(a: T, b: T): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return { ids: ids.sort(byId), manual: manual.sort(byId), owners };
}

export function loadExceptions(root: string): Exceptions {
  const path = join(root, EXCEPTIONS_FILE);
  if (!existsSync(path)) return { ids: [], manual: [], owners: {} };
  return parseExceptions(readFileSync(path, "utf8"));
}
