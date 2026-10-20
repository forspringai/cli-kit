export type Env = Readonly<Record<string, string | undefined>>;
export type ProductOptions = {
    /** The account's product key: `sitespring`, `dataspring`, `pulsespring`, `appspring`. */
    readonly product: string;
    /** How a person reads it: "SiteSpring". Defaults to the key. */
    readonly productName?: string;
    /** The command that runs this CLI, for the fixes the kit prints. Defaults to the key. */
    readonly command?: string;
    /** The process environment; defaults to `process.env`. */
    readonly env?: Env;
    /** Where `.forspring.json` is looked for; defaults to `process.cwd()`. */
    readonly cwd?: string;
    /** For tests and other runtimes; defaults to the global `fetch`. */
    readonly fetch?: typeof fetch;
    /** Milliseconds since the epoch; for tests. */
    readonly now?: () => number;
};
export declare function checkProduct(product: string): void;
/** `<PRODUCT>_…`: `sitespring` → `SITESPRING`. */
export declare const envPrefix: (product: string) => string;
/** The suite's variable names for one product. */
export declare function envNames(product: string): {
    readonly apiKey: `${string}_API_KEY`;
    readonly org: `${string}_ORG`;
    readonly apiUrl: `${string}_API_URL`;
};
/** The account's issuer. `FORSPRING_ACCOUNT_URL` points a CLI at another one (tests, staging). */
export declare const DEFAULT_ACCOUNT_URL = "https://account.forspring.ai";
export declare function accountUrl(env?: Env): string;
/** The product's own CLI at the account: known there without registering (account D-39). */
export declare const cliClientId: (product: string) => string;
export type Resolved = {
    readonly product: string;
    readonly productName: string;
    readonly command: string;
    readonly env: Env;
    readonly cwd: string;
    readonly fetch: typeof fetch;
    readonly now: () => number;
};
export declare function resolve(o: ProductOptions): Resolved;
