// --json, and the plain text for a person. JSON is the result as is; text is a refusal as
// "reason: note" and "Fix: fix", or a result's note, or its fields one per line.
import { exitFor, type ExitCode } from "./exit.js";
import type { Env } from "./product.js";

/** `--json` anywhere on the line, or FORSPRING_FORMAT=json. Products that default to JSON pass their own. */
export function wantsJson(argv: readonly string[] = process.argv, env: Env = process.env): boolean {
  return argv.includes("--json") || env.FORSPRING_FORMAT === "json";
}

function line(key: string, value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "object") return `${key}: ${JSON.stringify(value)}`;
  return `${key}: ${String(value)}`;
}

export function toText(result: unknown): string {
  if (result === null || typeof result !== "object") return `${String(result)}\n`;
  const r = result as Record<string, unknown>;
  if (r.ok === false) {
    const orgs = Array.isArray(r.orgs) && r.orgs.length > 0 ? `\nYour orgs: ${(r.orgs as { org: string; org_name?: string }[]).map((o) => (o.org_name && o.org_name !== o.org ? `${o.org} (${o.org_name})` : o.org)).join(", ")}` : "";
    return `${String(r.reason)}: ${String(r.note ?? "")}${orgs}${r.fix ? `\nFix: ${String(r.fix)}` : ""}\n`;
  }
  if (typeof r.note === "string") return `${r.note}\n`;
  return `${Object.entries(r)
    .filter(([k]) => k !== "ok")
    .map(([k, v]) => line(k, v))
    .filter((x): x is string => x !== null)
    .join("\n")}\n`;
}

/**
 * Prints a result and returns its exit code: JSON to stdout, or text (a refusal to stderr). Set
 * `process.exitCode` to what it returns.
 */
export function emit(result: unknown, o: { json: boolean; stdout?: (s: string) => void; stderr?: (s: string) => void }): ExitCode {
  const out = o.stdout ?? ((s: string) => void process.stdout.write(s));
  const err = o.stderr ?? ((s: string) => void process.stderr.write(s));
  const failed = (result as { ok?: unknown } | null)?.ok === false;
  if (o.json) out(`${JSON.stringify(result, null, 2)}\n`);
  else (failed ? err : out)(toText(result));
  return exitFor(result);
}
