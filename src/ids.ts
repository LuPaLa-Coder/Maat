export interface IdToken {
  id: string;
  prefix: string;
  index: number;
}

export interface IdMatcher {
  /** Sorgente regex di un token ID (senza flag, senza gruppi di cattura). */
  source: string;
  find(text: string): IdToken[];
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function escapeForRegex(s: string): string {
  return escapeRegex(s);
}

export interface AliasMatcher {
  /** ID di criterio citati nel testo con una delle forme alternative. */
  find(text: string): string[];
}

/** Forme alternative degli ID: `{prefix}` e `{rest}` sono le parti prima e dopo il primo trattino. */
export function buildAliasMatcher(ids: readonly string[], forms: readonly string[]): AliasMatcher {
  const aliases = new Map<string, string>();
  for (const id of ids) {
    const dash = id.indexOf("-");
    if (dash < 0) continue;
    const prefix = id.slice(0, dash);
    const rest = id.slice(dash + 1);
    for (const form of forms) {
      const alias = form.replaceAll("{prefix}", prefix).replaceAll("{rest}", rest);
      if (alias !== id && !aliases.has(alias)) aliases.set(alias, id);
    }
  }
  if (aliases.size === 0) return { find: () => [] };
  const alternation = [...aliases.keys()]
    .sort((a, b) => b.length - a.length || (a < b ? -1 : 1))
    .map(escapeRegex)
    .join("|");
  const source = `(?<![A-Za-z0-9])(?:${alternation})(?![A-Za-z0-9])`;
  return {
    find(text: string): string[] {
      const out: string[] = [];
      for (const m of text.matchAll(new RegExp(source, "g"))) {
        const id = aliases.get(m[0]);
        if (id) out.push(id);
      }
      return out;
    },
  };
}

export function buildIdMatcher(prefixes: readonly string[]): IdMatcher {
  const sorted = [...prefixes].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
  const alternation = sorted.map(escapeRegex).join("|");
  const source = `(?<![A-Za-z0-9-])(?:${alternation})-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*(?![A-Za-z0-9])`;
  return {
    source,
    find(text: string): IdToken[] {
      if (sorted.length === 0) return [];
      const out: IdToken[] = [];
      for (const m of text.matchAll(new RegExp(source, "g"))) {
        const id = m[0];
        out.push({ id, prefix: id.slice(0, id.indexOf("-")), index: m.index ?? 0 });
      }
      return out;
    },
  };
}
