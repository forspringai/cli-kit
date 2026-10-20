import { type Env } from "./product.js";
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
export declare function takeOrgFlag(argv: readonly string[], keepFor?: readonly string[]): {
    argv: string[];
    org: string | undefined;
};
/** Reads `{"org": "<org>"}`; null when the file is unreadable or names none. */
export declare function readProjectOrg(file: string): string | null;
/** The nearest .forspring.json naming an org, from `cwd` up. */
export declare function findProjectOrg(cwd: string): {
    org: string;
    file: string;
} | null;
/** Steps 1 to 3: the org named for this invocation, or null when none is. */
export declare function namedOrg(o: {
    product: string;
    flag?: string | undefined;
    env?: Env;
    cwd?: string;
}): NamedOrg | null;
/** The three ways to name an org, for a refusal's `fix`. */
export declare function howToNameOrg(product: string): string;
