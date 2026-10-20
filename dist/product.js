// A product, as the kit sees it: its key and the names everything else is derived from, the same in
// every product (hub one-way-in.md "Same names everywhere").
const PRODUCT = /^[a-z][a-z0-9-]{0,30}$/;
export function checkProduct(product) {
    if (!PRODUCT.test(product))
        throw new TypeError(`cli-kit: "${product}" is not a product key (lowercase, like "sitespring")`);
}
/** `<PRODUCT>_…`: `sitespring` → `SITESPRING`. */
export const envPrefix = (product) => product.toUpperCase().replace(/-/g, "_");
/** The suite's variable names for one product. */
export function envNames(product) {
    const p = envPrefix(product);
    return { apiKey: `${p}_API_KEY`, org: `${p}_ORG`, apiUrl: `${p}_API_URL` };
}
/** The account's issuer. `FORSPRING_ACCOUNT_URL` points a CLI at another one (tests, staging). */
export const DEFAULT_ACCOUNT_URL = "https://account.forspring.ai";
export function accountUrl(env = process.env) {
    const raw = env.FORSPRING_ACCOUNT_URL;
    const url = new URL(raw && raw.length > 0 ? raw : DEFAULT_ACCOUNT_URL);
    if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
        throw new TypeError(`cli-kit: FORSPRING_ACCOUNT_URL must be https (got ${url.origin})`);
    return url.origin;
}
/** The product's own CLI at the account: known there without registering (account D-39). */
export const cliClientId = (product) => `${product}-cli`;
export function resolve(o) {
    checkProduct(o.product);
    return {
        product: o.product,
        productName: o.productName ?? o.product,
        command: o.command ?? o.product,
        env: o.env ?? process.env,
        cwd: o.cwd ?? process.cwd(),
        fetch: o.fetch ?? ((...a) => fetch(...a)),
        now: o.now ?? Date.now,
    };
}
