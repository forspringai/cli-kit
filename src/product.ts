// A product, as the kit sees it: its key and the names everything else is derived from, the same in
// every product (hub one-way-in.md "Same names everywhere").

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

const PRODUCT = /^[a-z][a-z0-9-]{0,30}$/;

export function checkProduct(product: string): void {
  if (!PRODUCT.test(product)) throw new TypeError(`cli-kit: "${product}" is not a product key (lowercase, like "sitespring")`);
}

/** `<PRODUCT>_…`: `sitespring` → `SITESPRING`. */
export const envPrefix = (product: string) => product.toUpperCase().replace(/-/g, "_");

/** The suite's variable names for one product. */
export function envNames(product: string) {
  const p = envPrefix(product);
  return { apiKey: `${p}_API_KEY`, org: `${p}_ORG`, apiUrl: `${p}_API_URL` } as const;
}

/** The account's issuer. `FORSPRING_ACCOUNT_URL` points a CLI at another one (tests, staging). */
export const DEFAULT_ACCOUNT_URL = "https://account.forspring.ai";

export function accountUrl(env: Env = process.env): string {
  const raw = env.FORSPRING_ACCOUNT_URL;
  const url = new URL(raw && raw.length > 0 ? raw : DEFAULT_ACCOUNT_URL);
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    throw new TypeError(`cli-kit: FORSPRING_ACCOUNT_URL must be https (got ${url.origin})`);
  return url.origin;
}

/** The product's own CLI at the account: known there without registering (account D-39). */
export const cliClientId = (product: string) => `${product}-cli`;

export type Resolved = {
  readonly product: string;
  readonly productName: string;
  readonly command: string;
  readonly env: Env;
  readonly cwd: string;
  readonly fetch: typeof fetch;
  readonly now: () => number;
};

export function resolve(o: ProductOptions): Resolved {
  checkProduct(o.product);
  return {
    product: o.product,
    productName: o.productName ?? o.product,
    command: o.command ?? o.product,
    env: o.env ?? process.env,
    cwd: o.cwd ?? process.cwd(),
    fetch: o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a)),
    now: o.now ?? Date.now,
  };
}
