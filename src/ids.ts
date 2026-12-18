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
