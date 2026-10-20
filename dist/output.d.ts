import { type ExitCode } from "./exit.js";
import type { Env } from "./product.js";
/** `--json` anywhere on the line, or FORSPRING_FORMAT=json. Products that default to JSON pass their own. */
export declare function wantsJson(argv?: readonly string[], env?: Env): boolean;
export declare function toText(result: unknown): string;
/**
 * Prints a result and returns its exit code: JSON to stdout, or text (a refusal to stderr). Set
 * `process.exitCode` to what it returns.
 */
export declare function emit(result: unknown, o: {
    json: boolean;
    stdout?: (s: string) => void;
    stderr?: (s: string) => void;
}): ExitCode;
