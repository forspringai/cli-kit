// Which org an invocation names (hub D-99 item 4, one-way-in.md "Agents: CLI"):
//
//   1. --org <org> on the command
//   2. <PRODUCT>_ORG, then FORSPRING_ORG
//   3. .forspring.json in this directory or a parent: {"org": "<org>"}
//
// Steps 4 (the key's own org) and 5 (the only org signed in to) need the credentials, and are
// `credentialFor`'s. There is no machine-wide current org and no `auth use`: one file shared by
// every agent on a machine moved them all between orgs.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { envNames, type Env } from "./product.js";

export type OrgSource = "--org" | `${string}_ORG` | ".forspring.json";

export type NamedOrg = {
  readonly org: string;
  readonly from: OrgSource;
  /** The .forspring.json it came from. */
  readonly file?: string;
};

/**
 * Takes `--org <org>` and `--org=<org>` out of a command line, wherever they are, so every command
 * takes it without declaring it. `argv` is `process.argv` (node, script, ...args): the first two are
 * left alone. A command that has its own `--org` (a product's `auth logout --org`) is skipped when
 * its first word is in `keepFor`.
 */
export function takeOrgFlag(argv: readonly string[], keepFor: readonly string[] = []): { argv: string[]; org: string | undefined } {
  if (argv[2] !== undefined && keepFor.includes(argv[2])) return { argv: [...argv], org: undefined };
  const out: string[] = [];
  let org: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (i >= 2 && arg === "--") {
      out.push(...argv.slice(i));
      break;
    }
    if (i >= 2 && arg === "--org" && i + 1 < argv.length) {
      org = argv[i + 1];
      i++;
    } else if (i >= 2 && arg.startsWith("--org=")) {
      org = arg.slice("--org=".length);
    } else out.push(arg);
  }
  return { argv: out, org };
}

/** Reads `{"org": "<org>"}`; null when the file is unreadable or names none. */
export function readProjectOrg(file: string): string | null {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as { org?: unknown };
    return typeof parsed.org === "string" && parsed.org.trim().length > 0 ? parsed.org.trim() : null;
  } catch {
    return null;
  }
}

/** The nearest .forspring.json naming an org, from `cwd` up. */
export function findProjectOrg(cwd: string): { org: string; file: string } | null {
  for (let dir = cwd; ; dir = dirname(dir)) {
    const file = join(dir, ".forspring.json");
    if (existsSync(file)) {
      const org = readProjectOrg(file);
      // A file that names nothing does not stop the walk: a parent's may.
      if (org !== null) return { org, file };
    }
    if (dirname(dir) === dir) return null;
  }
}

/** Steps 1 to 3: the org named for this invocation, or null when none is. */
export function namedOrg(o: { product: string; flag?: string | undefined; env?: Env; cwd?: string }): NamedOrg | null {
  const env = o.env ?? process.env;
  const flag = o.flag?.trim();
  if (flag) return { org: flag, from: "--org" };
  for (const name of [envNames(o.product).org, "FORSPRING_ORG"]) {
    const value = env[name]?.trim();
    if (value) return { org: value, from: name as OrgSource };
  }
  const found = findProjectOrg(o.cwd ?? process.cwd());
  return found === null ? null : { org: found.org, from: ".forspring.json", file: found.file };
}

/** The three ways to name an org, for a refusal's `fix`. */
export function howToNameOrg(product: string): string {
  return `Name one with --org <org>, ${envNames(product).org} or FORSPRING_ORG, or a .forspring.json with {"org": "<org>"}.`;
}
