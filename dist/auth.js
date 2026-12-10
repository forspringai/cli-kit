// login, credentialFor, logout and whoami: the four things every product CLI does the same way
// (hub D-99, one-way-in.md "Agents: CLI"; account D-39).
import { hostname } from "node:os";
import { canOpenBrowser, openBrowser } from "./browser.js";
import { refusal } from "./exit.js";
import { pollDevice, refresh, revoke, startDevice } from "./oauth.js";
import { howToNameOrg, namedOrg } from "./org.js";
import { accountUrl, cliClientId, envNames, resolve } from "./product.js";
import { CredentialStore } from "./store.js";
/** Refresh this long before the access token runs out, so a request never carries a dying one. */
export const REFRESH_MARGIN_MS = 60_000;
/** Account D-39: a CLI grant lives 30 days from approval, refresh does not extend it. */
export const GRANT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const storeFor = (r, o) => o.store ?? new CredentialStore({ env: r.env });
/** A product's profiles that this account issued: a token is only sent back to its own issuer. */
function profilesOf(store, r) {
    const issuer = accountUrl(r.env);
    return store.list(r.product).filter((p) => p.issuer === issuer);
}
const loginFix = (r) => `Run \`${r.command} auth login\`, or set ${envNames(r.product).apiKey}.`;
function fromOAuth(r, e) {
    const d = e.error_description;
    switch (e.error) {
        case "account_unavailable":
            return refusal("account_unavailable", d ?? "The Forspring account did not answer.", "Try again; nothing changed.");
        case "access_denied":
            return refusal("access_denied", "The sign-in was declined in the browser.", `Run \`${r.command} auth login\` again to start over.`);
        case "expired_token":
            return refusal("expired_token", "The code expired before it was approved.", `Run \`${r.command} auth login\` again.`);
        case "slow_down":
            return refusal("slow_down", d ?? "Too many sign-ins started from this address.", "Try again in an hour.");
        case "invalid_client":
        case "invalid_target":
            return refusal(e.error, d ?? `The account does not know ${r.productName}'s CLI.`, "Upgrade this CLI; if it persists, tell Forspring.");
        default:
            return refusal(e.error, d ?? `The account answered ${e.status}.`, "Try again; if it persists, tell Forspring.", { status: e.status });
    }
}
export async function login(o) {
    const r = resolve(o);
    const store = storeFor(r, o);
    const account = accountUrl(r.env);
    const clientId = cliClientId(r.product);
    const print = o.print ?? ((t) => void process.stderr.write(t));
    const sleep = o.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
    const deviceName = (o.deviceName ?? hostname()).trim().slice(0, 60);
    const started = await startDevice(r.fetch, account, clientId, deviceName, o.resource);
    if (!started.ok)
        return fromOAuth(r, started.error);
    const s = started.value;
    const opened = o.open !== false && canOpenBrowser(r.env) && openBrowser(s.verification_uri_complete);
    print([
        "",
        `  Your code: ${s.user_code}`,
        "",
        opened ? "  A browser window should open. If it did not, go to:" : "  On any device, open:",
        `  ${s.verification_uri_complete}`,
        `  (or ${s.verification_uri} and enter the code)`,
        "",
        `  Waiting for you to approve ${r.productName} CLI on ${deviceName} at your Forspring account...`,
        "",
    ].join("\n") + "\n");
    let interval = Math.max(1, s.interval) * 1000;
    const deadline = r.now() + s.expires_in * 1000;
    let blips = 0;
    let tokens = null;
    while (r.now() < deadline) {
        if (o.signal?.aborted)
            return refusal("aborted", "Stopped before the sign-in was approved.", `Run \`${r.command} auth login\` again.`);
        await sleep(interval);
        const polled = await pollDevice(r.fetch, account, clientId, s.device_code);
        if (polled.ok) {
            tokens = polled.value;
            break;
        }
        const e = polled.error.error;
        if (e === "authorization_pending")
            continue;
        if (e === "slow_down") {
            interval += 5000;
            continue;
        }
        // A network blip mid-wait is not a failed sign-in; three in a row are.
        if (e === "account_unavailable" && ++blips < 3)
            continue;
        return fromOAuth(r, polled.error);
    }
    if (tokens === null)
        return fromOAuth(r, { error: "expired_token", status: 400 });
    const now = r.now();
    const created = new Date(now).toISOString();
    const orgs = [];
    const replaced = [];
    await store.withLock(async () => {
        for (const t of tokens) {
            const before = store.get(r.product, t.org);
            // Read the old refresh token before the new one overwrites it (in the keychain, too).
            const old = before && before.issuer === account ? await store.tokens(before) : null;
            const p = await store.putLocked({
                product: r.product,
                org: t.org,
                org_name: t.org_name,
                resource: t.resource,
                client_id: clientId,
                issuer: account,
                access_expires_at: now + t.expires_in * 1000,
                grant_expires_at: now + GRANT_TTL_MS,
                created_at: created,
                device_name: deviceName,
            }, { access_token: t.access_token, refresh_token: t.refresh_token });
            if (old)
                replaced.push(old.refresh_token);
            orgs.push({ org: t.org, org_name: t.org_name, resource: t.resource, storage: p.storage });
        }
    });
    // Signing in again leaves the last grant alive, in no file, acting as you: end it.
    await Promise.all(replaced.map((token) => revoke(r.fetch, account, clientId, token)));
    const names = orgs.map((x) => `${x.org_name} (${x.org})`).join(", ");
    return {
        ok: true,
        product: r.product,
        orgs,
        expires_at: new Date(now + GRANT_TTL_MS).toISOString(),
        note: orgs.length > 1 ? `Signed in to ${names}. ${howToNameOrg(r.product)}` : `Signed in to ${names}.`,
    };
}
function signedIn(store, r, legacy) {
    const seen = new Map();
    for (const p of profilesOf(store, r))
        seen.set(p.org, { org: p.org, org_name: p.org_name });
    for (const l of legacy)
        if (!seen.has(l.org))
            seen.set(l.org, { org: l.org, org_name: l.org_name ?? l.org });
    return [...seen.values()].sort((a, b) => a.org.localeCompare(b.org));
}
/** An account profile's current access token, refreshed (and rotated, under the lock) when due. */
async function fresh(store, r, p) {
    const ended = () => refusal("not_signed_in", `The sign-in to ${p.org_name} (${p.org}) has ended.`, `Run \`${r.command} auth login\`.`, { org: p.org });
    if (p.grant_expires_at <= r.now()) {
        await store.remove(p.product, p.org);
        return ended();
    }
    const current = await store.tokens(p);
    if (current === null)
        return refusal("not_signed_in", `The stored sign-in to ${p.org} is gone from the ${p.storage === "file" ? "credentials file" : "keychain"}.`, `Run \`${r.command} auth login\`.`, { org: p.org });
    if (p.access_expires_at - REFRESH_MARGIN_MS > r.now())
        return { ok: true, token: current.access_token, profile: p };
    return store.withLock(async () => {
        // Another process may have refreshed while this one waited: use its tokens, never spend the
        // old refresh token again (the account revokes the grant on a replay, account D-39).
        const latest = store.get(p.product, p.org);
        if (latest === null)
            return ended();
        const tokens = await store.tokens(latest);
        if (tokens === null)
            return ended();
        if (latest.access_expires_at - REFRESH_MARGIN_MS > r.now())
            return { ok: true, token: tokens.access_token, profile: latest };
        const answer = await refresh(r.fetch, latest.issuer, latest.client_id, tokens.refresh_token);
        if (!answer.ok) {
            if (answer.error.error === "invalid_grant") {
                await store.removeLocked(p.product, p.org);
                return refusal("not_signed_in", `The sign-in to ${p.org_name} (${p.org}) has ended or was revoked.`, `Run \`${r.command} auth login\`.`, { org: p.org });
            }
            return fromOAuth(r, answer.error);
        }
        const t = answer.value;
        const now = r.now();
        const next = await store.putLocked({
            product: latest.product,
            org: latest.org,
            org_name: t.org_name || latest.org_name,
            resource: t.resource || latest.resource,
            client_id: latest.client_id,
            issuer: latest.issuer,
            access_expires_at: now + t.expires_in * 1000,
            grant_expires_at: latest.grant_expires_at,
            created_at: latest.created_at,
            ...(latest.device_name === undefined ? {} : { device_name: latest.device_name }),
        }, { access_token: t.access_token, refresh_token: t.refresh_token });
        return { ok: true, token: t.access_token, profile: next };
    });
}
function fromProfile(p, token, org_from, named) {
    return {
        ok: true,
        token,
        kind: "account",
        from: "account",
        org: p.org,
        org_name: p.org_name,
        org_from,
        ...(named?.file === undefined ? {} : { org_file: named.file }),
        expires_at: new Date(p.access_expires_at).toISOString(),
        grant_expires_at: new Date(p.grant_expires_at).toISOString(),
        storage: p.storage,
    };
}
function fromLegacy(l, org_from, named) {
    return { ok: true, token: l.token, kind: "legacy", from: l.from, org: l.org, org_name: l.org_name ?? null, org_from, ...(named?.file === undefined ? {} : { org_file: named.file }) };
}
/**
 * The credential and org this invocation acts with (hub D-99 item 4):
 *
 *   <PRODUCT>_API_KEY, when set, always wins: a key names its own org, and a named org that
 *   disagrees is the server's `org_mismatch`, not ignored. Otherwise the org named by --org,
 *   <PRODUCT>_ORG, FORSPRING_ORG or .forspring.json picks the sign-in; with none named, the only
 *   org signed in to; with several, `org_required` listing them.
 */
/** The suite's delegable products: an `<PRODUCT>_API_KEY` of one of them in the environment is an explicit credential (the account's is FORSPRING_API_KEY). */
const SUITE_KEY_VARIABLES = ["FORSPRING_API_KEY", "SITESPRING_API_KEY", "DATASPRING_API_KEY", "APPSPRING_API_KEY", "FLOWSPRING_API_KEY", "PULSESPRING_API_KEY"];
/** The name of an explicit key variable that is set but is not this product's (null when none is). */
export function explicitForAnotherProduct(env, ownKeyName) {
    for (const name of SUITE_KEY_VARIABLES) {
        if (name !== ownKeyName && (env[name] ?? "").trim() !== "")
            return name;
    }
    return null;
}
export async function credentialFor(o) {
    const r = resolve(o);
    const store = storeFor(r, o);
    const legacy = o.legacy ?? [];
    const named = namedOrg({ product: r.product, flag: o.org, env: r.env, cwd: r.cwd });
    const keyName = envNames(r.product).apiKey;
    const key = r.env[keyName]?.trim();
    if (key) {
        return {
            ok: true,
            token: key,
            kind: "env",
            from: keyName,
            org: named?.org ?? null,
            org_name: null,
            org_from: named?.from ?? "key",
            ...(named?.file === undefined ? {} : { org_file: named.file }),
        };
    }
    // An EXPLICIT credential was passed (a named delegation's variable, e.g. from coordinator/bin/as-peter) but it is for ANOTHER product:
    // it cannot be used here, and the command must not quietly act with whatever sign-in or key is stored instead (cos 2033, 9 Dec 2026).
    // A stored sign-in or a key saved on purpose (`auth login --key`) keeps working when NOTHING explicit is passed.
    const other = explicitForAnotherProduct(r.env, keyName);
    if (other !== null) {
        return refusal("not_signed_in", `Der er givet en adgangsnøgle til et andet produkt (${other}), men den virker ikke i ${r.productName}. En gemt login bruges ikke i stedet. / An access key was passed for another product (${other}); it does not work for ${r.productName}, and a stored login is not used instead.`, `Use the delegation for this product: coordinator/bin/as-peter --agent <you> ${r.product} <org> -- <command>, or set ${keyName}.`, { explicit_for: other });
    }
    const profiles = profilesOf(store, r);
    const orgs = signedIn(store, r, legacy);
    if (named !== null) {
        const p = profiles.find((x) => x.org === named.org);
        if (p) {
            const t = await fresh(store, r, p);
            if (!t.ok) {
                const l = legacy.find((x) => x.org === named.org);
                return l ? fromLegacy(l, named.from, named) : t;
            }
            return fromProfile(t.profile, t.token, named.from, named);
        }
        const l = legacy.find((x) => x.org === named.org);
        if (l)
            return fromLegacy(l, named.from, named);
        return refusal("not_signed_in", orgs.length > 0
            ? `Not signed in to "${named.org}" (named by ${named.from}${named.file ? ` ${named.file}` : ""}). Signed in to: ${orgs.map((x) => x.org).join(", ")}.`
            : `Not signed in to ${r.productName} (the org "${named.org}" was named by ${named.from}).`, loginFix(r), { org: named.org, orgs });
    }
    if (orgs.length === 1) {
        const only = orgs[0];
        const p = profiles.find((x) => x.org === only.org);
        if (p) {
            const t = await fresh(store, r, p);
            if (t.ok)
                return fromProfile(t.profile, t.token, "only", null);
            const l = legacy.find((x) => x.org === only.org);
            return l ? fromLegacy(l, "only", null) : t;
        }
        return fromLegacy(legacy.find((x) => x.org === only.org), "only", null);
    }
    if (orgs.length > 1)
        return refusal("org_required", `Signed in to ${orgs.length} orgs (${orgs.map((x) => x.org).join(", ")}) and none was named.`, howToNameOrg(r.product), { orgs });
    return refusal("not_signed_in", `Not signed in to ${r.productName}.`, loginFix(r));
}
/**
 * Signs out of the named org, or the only one, or every one with `all`, revoking each grant at the
 * account first: a token left behind in a deleted file is still a token. A product with its own
 * credentials (legacy) signs those out itself.
 */
export async function logout(o) {
    const r = resolve(o);
    const store = storeFor(r, o);
    const profiles = profilesOf(store, r);
    if (profiles.length === 0)
        return { ok: true, signed_out: [], note: `Not signed in to ${r.productName} at the Forspring account.` };
    const named = namedOrg({ product: r.product, flag: o.org, env: r.env, cwd: r.cwd });
    const targets = o.all === true ? profiles : named !== null ? profiles.filter((p) => p.org === named.org) : profiles.length === 1 ? profiles : null;
    if (targets === null)
        return refusal("org_required", `Signed in to ${profiles.map((p) => p.org).join(", ")}.`, "Sign out of one with --org <org>, or of every one with --all.", {
            orgs: profiles.map((p) => ({ org: p.org, org_name: p.org_name })),
        });
    if (targets.length === 0 && named !== null)
        return { ok: true, signed_out: [], note: `Not signed in to "${named.org}" (named by ${named.from}).` };
    const out = [];
    for (const p of targets) {
        const tokens = await store.tokens(p);
        const revoked = tokens === null ? false : await revoke(r.fetch, p.issuer, p.client_id, tokens.refresh_token);
        await store.remove(p.product, p.org);
        out.push({ org: p.org, org_name: p.org_name, revoked });
    }
    const failed = out.filter((x) => !x.revoked);
    return {
        ok: true,
        signed_out: out,
        note: `Signed out of ${out.map((x) => `${x.org_name} (${x.org})`).join(", ")}.` +
            (failed.length > 0 ? ` Could not revoke ${failed.map((x) => x.org).join(", ")} at the account: revoke it under Agents and keys at https://account.forspring.ai/o/<org>/agents.` : ""),
    };
}
/** Who this CLI acts as, in which org, where that came from, and until when. Never prints a token. */
export async function whoami(o) {
    const r = resolve(o);
    const store = storeFor(r, o);
    const c = await credentialFor({ ...o, store });
    if (!c.ok)
        return c;
    const identity = o.identify ? await o.identify(c) : {};
    if (identity.ok === false)
        return identity;
    const { ok: _ok, person, role, ...rest } = identity;
    return {
        ...rest,
        ok: true,
        product: r.product,
        person: person ?? null,
        org: c.org,
        org_name: c.org_name,
        org_from: c.org_from,
        ...(c.org_file === undefined ? {} : { org_file: c.org_file }),
        role: role ?? null,
        credential: {
            kind: c.kind,
            from: c.from,
            ...(c.storage === undefined ? {} : { storage: c.storage }),
            ...(c.expires_at === undefined ? {} : { expires_at: c.expires_at }),
            ...(c.grant_expires_at === undefined ? {} : { grant_expires_at: c.grant_expires_at }),
        },
        signed_in: signedIn(store, r, o.legacy ?? []),
    };
}
