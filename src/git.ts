import { execFileSync } from "node:child_process";

/**
 * Esegue git in sola lettura; `undefined` se il comando fallisce.
 * Programmi e chiavi fidate della configurazione locale sono sovrascritti: chi scrive
 * in `.git/config` non deve poter rendere valida una firma.
 */
export function git(cwd: string, ...args: string[]): string | undefined {
  const fixed = [
    "--no-replace-objects",
    "-c", "gpg.program=gpg",
    "-c", "gpg.openpgp.program=gpg",
    "-c", "gpg.ssh.program=ssh-keygen",
    "-c", "gpg.ssh.allowedSignersFile=/dev/null",
  ];
  try {
    return execFileSync("git", [...fixed, ...args], {
      cwd,
      encoding: "utf8",
      env: { ...process.env, LC_ALL: "C" },
      maxBuffer: 256 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return undefined;
  }
}

export function headCommit(cwd: string): string | undefined {
  return git(cwd, "rev-parse", "--verify", "HEAD")?.trim();
}

/** Identificativo del contenuto di un file in un commit o branch. */
export function blobId(cwd: string, ref: string, path: string): string | undefined {
  return git(cwd, "rev-parse", "--verify", `${ref}:./${path}`)?.trim();
}

export function hasRef(cwd: string, ref: string): boolean {
  return git(cwd, "rev-parse", "--verify", `${ref}^{commit}`) !== undefined;
}

export function isShallow(cwd: string): boolean {
  return git(cwd, "rev-parse", "--is-shallow-repository")?.trim() !== "false";
}

export function isAncestor(cwd: string, commit: string, head: string): boolean {
  return git(cwd, "merge-base", "--is-ancestor", commit, head) !== undefined;
}

export interface CommitAuthorship {
  authorEmail: string;
  /** Impronte della chiave (e della chiave primaria) se la firma è crittograficamente valida. */
  signedBy: string[];
}

export function lastCommitOf(cwd: string, head: string, path: string): CommitAuthorship | undefined {
  const sha = git(cwd, "rev-list", "--max-count=1", head, "--", `:(literal)${path}`)?.trim();
  if (!sha) return undefined;
  const out = git(cwd, "log", "-1", "--no-show-signature", "--format=%ae%x00%G?%x00%GF%x00%GP", sha);
  const [authorEmail, status, key, primary] = (out ?? "").trimEnd().split("\0");
  if (authorEmail === undefined) return undefined;
  // U: firma valida, chiave senza fiducia locale. La fiducia la dà approval.approvers.
  const valid = status === "G" || status === "U";
  return { authorEmail, signedBy: valid ? [key, primary].filter((k): k is string => !!k) : [] };
}
