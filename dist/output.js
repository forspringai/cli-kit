// --json, and the plain text for a person. JSON is the result as is; text is a refusal as
// "reason: note" and "Fix: fix", or a result's note, or its fields one per line.
import { exitFor } from "./exit.js";
/** `--json` anywhere on the line, or FORSPRING_FORMAT=json. Products that default to JSON pass their own. */
export function wantsJson(argv = process.argv, env = process.env) {
    return argv.includes("--json") || env.FORSPRING_FORMAT === "json";
}
function line(key, value) {
    if (value === undefined || value === null)
        return null;
    if (typeof value === "object")
        return `${key}: ${JSON.stringify(value)}`;
    return `${key}: ${String(value)}`;
}
export function toText(result) {
    if (result === null || typeof result !== "object")
        return `${String(result)}\n`;
    const r = result;
    if (r.ok === false) {
        const orgs = Array.isArray(r.orgs) && r.orgs.length > 0 ? `\nYour orgs: ${r.orgs.map((o) => (o.org_name && o.org_name !== o.org ? `${o.org} (${o.org_name})` : o.org)).join(", ")}` : "";
        return `${String(r.reason)}: ${String(r.note ?? "")}${orgs}${r.fix ? `\nFix: ${String(r.fix)}` : ""}\n`;
    }
    if (typeof r.note === "string")
        return `${r.note}\n`;
    return `${Object.entries(r)
        .filter(([k]) => k !== "ok")
        .map(([k, v]) => line(k, v))
        .filter((x) => x !== null)
        .join("\n")}\n`;
}
/**
 * Prints a result and returns its exit code: JSON to stdout, or text (a refusal to stderr). Set
 * `process.exitCode` to what it returns.
 */
export function emit(result, o) {
    const out = o.stdout ?? ((s) => void process.stdout.write(s));
    const err = o.stderr ?? ((s) => void process.stderr.write(s));
    const failed = result?.ok === false;
    if (o.json)
        out(`${JSON.stringify(result, null, 2)}\n`);
    else
        (failed ? err : out)(toText(result));
    return exitFor(result);
}
