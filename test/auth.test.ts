import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { credentialFor, login, logout, whoami } from "../src/auth.js";
import { EXIT, exitFor } from "../src/exit.js";
import { CredentialStore } from "../src/store.js";
import { fakeAccount, type FakeAccount } from "./fake-account.js";

let dir: string;
let cwd: string;
let account: FakeAccount;
let env: Record<string, string>;
let printed: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cli-kit-"));
  cwd = mkdtempSync(join(tmpdir(), "cli-kit-cwd-"));
  account = fakeAccount();
  env = { FORSPRING_CONFIG_DIR: dir, FORSPRING_CREDENTIALS_STORE: "file", PATH: "" };
  printed = "";
});

const base = () => ({ product: "sitespring", productName: "SiteSpring", env, cwd, fetch: account.fetch, now: account.now, store: new CredentialStore({ env, keychain: null }) });

async function signIn(orgs: string[]) {
  let polls = 0;
  return login({
    ...base(),
    deviceName: "test-box",
    open: false,
    print: (t) => {
      printed += t;
    },
    sleep: async (ms) => {
      account.setNow(account.now() + ms);
      if (++polls === 2) account.approve(orgs);
    },
  });
}

describe("login", () => {
  it("runs the device flow, prints the code, and stores one profile per ticked org", async () => {
    const r = await signIn(["harbor", "vertex"]);
    expect(r).toMatchObject({ ok: true, product: "sitespring", orgs: [{ org: "harbor", org_name: "Harbor" }, { org: "vertex" }] });
    expect(printed).toContain("BCDF-GHJK");
    expect(printed).toContain("https://account.forspring.ai/device?user_code=BCDF-GHJK");
    const start = account.calls.find((c) => c.path === "/oauth/device_authorization")!;
    expect(start.body).toEqual({ client_id: "sitespring-cli", device_name: "test-box" });
    const file = join(dir, "credentials.json");
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(statSync(dir).mode & 0o777).toBe(0o700);
    const saved = JSON.parse(readFileSync(file, "utf8"));
    expect(Object.keys(saved.profiles).sort()).toEqual(["sitespring/harbor", "sitespring/vertex"]);
    expect(saved.profiles["sitespring/harbor"]).toMatchObject({ storage: "file", client_id: "sitespring-cli", issuer: "https://account.forspring.ai", resource: "https://api.sitespring.app/o/harbor" });
  });

  it("says declined and expired with the suite's exit codes", async () => {
    const denied = await login({ ...base(), open: false, print: () => {}, sleep: async () => account.deny() });
    expect(denied).toMatchObject({ ok: false, reason: "access_denied" });
    expect(exitFor(denied)).toBe(EXIT.forbidden);
    const expired = await login({ ...base(), open: false, print: () => {}, sleep: async (ms) => account.setNow(account.now() + ms * 200) });
    expect(expired).toMatchObject({ ok: false, reason: "expired_token" });
    expect(exitFor(expired)).toBe(EXIT.invalidState);
  });

  it("is account_unavailable when the account does not answer", async () => {
    account.down = true;
    const r = await login({ ...base(), open: false, print: () => {} });
    expect(r).toMatchObject({ ok: false, reason: "account_unavailable" });
    expect(exitFor(r)).toBe(1);
  });

  it("revokes the grant it replaces when signing in again", async () => {
    await signIn(["harbor"]);
    const first = JSON.parse(readFileSync(join(dir, "credentials.json"), "utf8")).profiles["sitespring/harbor"].refresh_token;
    await signIn(["harbor"]);
    expect(account.revokedGrants.has(account.grantOf(first)!)).toBe(true);
  });
});

describe("credentialFor: an explicit credential for another product never falls back to a stored login (cos 2033, 9 Dec 2026)", () => {
  it("explicit key of ANOTHER product + a stored sign-in: refuses (not_signed_in) naming the variable, never the stored login", async () => {
    await signIn(["harbor"]);
    env.DATASPRING_API_KEY = "fat_for_dataspring";
    const r = await credentialFor(base());
    expect(r).toMatchObject({ ok: false, reason: "not_signed_in", explicit_for: "DATASPRING_API_KEY" });
    expect(String((r as { note: string }).note)).toContain("DATASPRING_API_KEY");
    expect(JSON.stringify(r)).not.toContain("fat_for_dataspring");
    expect(exitFor(r)).toBe(EXIT.forbidden);
  });

  it("FORSPRING_API_KEY (the account's delegation) is explicit too: a product CLI does not fall back to its stored login", async () => {
    await signIn(["harbor"]);
    env.FORSPRING_API_KEY = "fat_for_account";
    expect(await credentialFor(base())).toMatchObject({ ok: false, reason: "not_signed_in", explicit_for: "FORSPRING_API_KEY" });
  });

  it("the product's OWN key wins, whatever else is set", async () => {
    await signIn(["harbor"]);
    env.DATASPRING_API_KEY = "fat_for_dataspring";
    env.SITESPRING_API_KEY = "fat_for_sitespring";
    expect(await credentialFor(base())).toMatchObject({ ok: true, kind: "env", token: "fat_for_sitespring" });
  });

  it("nothing explicit passed: a stored sign-in works, and a stored legacy key (auth login --key) keeps working", async () => {
    await signIn(["harbor"]);
    expect(await credentialFor(base())).toMatchObject({ ok: true, kind: "account", org: "harbor" });
    const legacy = [{ org: "acme", token: "ss_saved_on_purpose", from: "~/.sitespring/credentials.json" }];
    expect(await credentialFor({ ...base(), legacy, org: "acme" })).toMatchObject({ ok: true, kind: "legacy", token: "ss_saved_on_purpose" });
  });

  it("an empty variable is not explicit", async () => {
    await signIn(["harbor"]);
    env.DATASPRING_API_KEY = "  ";
    expect(await credentialFor(base())).toMatchObject({ ok: true, kind: "account" });
  });
});

describe("credentialFor", () => {
  it("uses the only org, and refuses org_required with the list when there are several", async () => {
    await signIn(["harbor"]);
    const one = await credentialFor(base());
    expect(one).toMatchObject({ ok: true, kind: "account", org: "harbor", org_from: "only" });
    expect(String((one as { token: string }).token)).toMatch(/^fat_/);

    await signIn(["harbor", "vertex"]);
    const many = await credentialFor(base());
    expect(many).toMatchObject({ ok: false, reason: "org_required", orgs: [{ org: "harbor" }, { org: "vertex" }] });
    expect(exitFor(many)).toBe(EXIT.invalid);
  });

  it("resolves --org, then <PRODUCT>_ORG, then FORSPRING_ORG, then .forspring.json", async () => {
    await signIn(["harbor", "vertex"]);
    writeFileSync(join(cwd, ".forspring.json"), JSON.stringify({ org: "harbor" }));
    expect(await credentialFor(base())).toMatchObject({ org: "harbor", org_from: ".forspring.json", org_file: join(cwd, ".forspring.json") });
    env.FORSPRING_ORG = "vertex";
    expect(await credentialFor(base())).toMatchObject({ org: "vertex", org_from: "FORSPRING_ORG" });
    env.SITESPRING_ORG = "harbor";
    expect(await credentialFor(base())).toMatchObject({ org: "harbor", org_from: "SITESPRING_ORG" });
    expect(await credentialFor({ ...base(), org: "vertex" })).toMatchObject({ org: "vertex", org_from: "--org" });
  });

  it("refuses a named org it is not signed in to, listing the ones it is", async () => {
    await signIn(["harbor"]);
    const r = await credentialFor({ ...base(), org: "acme" });
    expect(r).toMatchObject({ ok: false, reason: "not_signed_in", org: "acme", orgs: [{ org: "harbor" }] });
    expect(exitFor(r)).toBe(EXIT.forbidden);
  });

  it("lets <PRODUCT>_API_KEY win, the key naming its own org", async () => {
    await signIn(["harbor", "vertex"]);
    env.SITESPRING_API_KEY = "fsa_ci";
    expect(await credentialFor(base())).toMatchObject({ ok: true, kind: "env", token: "fsa_ci", from: "SITESPRING_API_KEY", org: null, org_from: "key" });
    expect(await credentialFor({ ...base(), org: "harbor" })).toMatchObject({ token: "fsa_ci", org: "harbor", org_from: "--org" });
  });

  it("is not_signed_in with the login command when nothing is stored", async () => {
    const r = await credentialFor({ ...base(), command: "sitespring" });
    expect(r).toMatchObject({ ok: false, reason: "not_signed_in", fix: "Run `sitespring auth login`, or set SITESPRING_API_KEY." });
  });

  it("refreshes an expired access token, rotating and storing the new pair", async () => {
    await signIn(["harbor"]);
    const before = (await credentialFor(base())) as { token: string };
    account.setNow(account.now() + 3600_000);
    const after = (await credentialFor(base())) as { token: string };
    expect(after.token).not.toBe(before.token);
    expect(account.calls.filter((c) => c.body.grant_type === "refresh_token")).toHaveLength(1);
    // The stored pair is the new one: a second call needs no refresh.
    expect(((await credentialFor(base())) as { token: string }).token).toBe(after.token);
    expect(account.calls.filter((c) => c.body.grant_type === "refresh_token")).toHaveLength(1);
  });

  it("refreshes once when several processes find the token expired at the same time", async () => {
    await signIn(["harbor"]);
    account.setNow(account.now() + 3600_000);
    // Separate stores, as separate processes have; one file and one lock between them.
    const results = await Promise.all(Array.from({ length: 5 }, () => credentialFor({ ...base(), store: new CredentialStore({ env, keychain: null }) })));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(new Set(results.map((r) => (r as { token: string }).token)).size).toBe(1);
    expect(account.calls.filter((c) => c.body.grant_type === "refresh_token")).toHaveLength(1);
    expect(account.revokedGrants.size).toBe(0);
  });

  it("drops a sign-in the account has ended and says to sign in again", async () => {
    await signIn(["harbor"]);
    const t = JSON.parse(readFileSync(join(dir, "credentials.json"), "utf8")).profiles["sitespring/harbor"].refresh_token;
    await account.fetch("https://account.forspring.ai/oauth/revoke", { method: "POST", body: new URLSearchParams({ token: t }).toString() });
    account.setNow(account.now() + 3600_000);
    const r = await credentialFor(base());
    expect(r).toMatchObject({ ok: false, reason: "not_signed_in" });
    expect(new CredentialStore({ env, keychain: null }).list("sitespring")).toHaveLength(0);
  });

  it("drops a grant past its 30 days without asking the account", async () => {
    await signIn(["harbor"]);
    account.setNow(account.now() + 31 * 86400_000);
    const n = account.calls.length;
    expect(await credentialFor(base())).toMatchObject({ ok: false, reason: "not_signed_in" });
    expect(account.calls.length).toBe(n);
  });

  it("is account_unavailable, keeping the sign-in, when a refresh cannot reach the account", async () => {
    await signIn(["harbor"]);
    account.setNow(account.now() + 3600_000);
    account.down = true;
    expect(await credentialFor(base())).toMatchObject({ ok: false, reason: "account_unavailable" });
    account.down = false;
    expect(await credentialFor(base())).toMatchObject({ ok: true });
  });

  it("counts a product's own (legacy) credentials in the resolution, the account's winning per org", async () => {
    const legacy = [
      { org: "harbor", token: "ss_old_harbor", from: "~/.sitespring/credentials.json" },
      { org: "acme", org_name: "Acme", token: "ss_old_acme", from: "~/.sitespring/credentials.json" },
    ];
    expect(await credentialFor({ ...base(), legacy: legacy.slice(0, 1) })).toMatchObject({ kind: "legacy", token: "ss_old_harbor", org: "harbor", org_from: "only" });
    await signIn(["harbor"]);
    expect(await credentialFor({ ...base(), legacy, org: "harbor" })).toMatchObject({ kind: "account", org: "harbor" });
    expect(await credentialFor({ ...base(), legacy, org: "acme" })).toMatchObject({ kind: "legacy", token: "ss_old_acme" });
    expect(await credentialFor({ ...base(), legacy })).toMatchObject({ reason: "org_required", orgs: [{ org: "acme" }, { org: "harbor" }] });
  });

  it("never sends a token to another issuer than the one that made it", async () => {
    await signIn(["harbor"]);
    env.FORSPRING_ACCOUNT_URL = "https://account.example.test";
    expect(await credentialFor(base())).toMatchObject({ ok: false, reason: "not_signed_in" });
  });

  it("keeps products apart in the shared file", async () => {
    await signIn(["harbor"]);
    expect(await credentialFor({ ...base(), product: "dataspring" })).toMatchObject({ ok: false, reason: "not_signed_in" });
  });
});

describe("logout", () => {
  it("revokes at the account and removes the profile", async () => {
    await signIn(["harbor"]);
    const t = JSON.parse(readFileSync(join(dir, "credentials.json"), "utf8")).profiles["sitespring/harbor"].refresh_token;
    const r = await logout(base());
    expect(r).toMatchObject({ ok: true, signed_out: [{ org: "harbor", revoked: true }] });
    expect(account.revokedGrants.has(account.grantOf(t)!)).toBe(true);
    expect(new CredentialStore({ env, keychain: null }).list("sitespring")).toHaveLength(0);
  });

  it("needs --org or --all with several, and takes them", async () => {
    await signIn(["harbor", "vertex"]);
    expect(await logout(base())).toMatchObject({ ok: false, reason: "org_required" });
    expect(await logout({ ...base(), org: "vertex" })).toMatchObject({ ok: true, signed_out: [{ org: "vertex" }] });
    expect(await logout({ ...base(), all: true })).toMatchObject({ ok: true, signed_out: [{ org: "harbor" }] });
  });
});

describe("whoami", () => {
  it("answers org, where it came from, the credential, and the product's identity, never a token", async () => {
    await signIn(["harbor", "vertex"]);
    const r = await whoami({
      ...base(),
      org: "harbor",
      identify: async (c) => ({ person: "peter@example.com", role: c.org === "harbor" ? "admin" : null, key_id: "agt_1" }),
    });
    expect(r).toMatchObject({
      ok: true,
      product: "sitespring",
      person: "peter@example.com",
      org: "harbor",
      org_name: "Harbor",
      org_from: "--org",
      role: "admin",
      key_id: "agt_1",
      credential: { kind: "account", from: "account", storage: "file" },
      signed_in: [{ org: "harbor" }, { org: "vertex" }],
    });
    expect(JSON.stringify(r)).not.toMatch(/fat_|frt_/);
  });

  it("passes the product's refusal on", async () => {
    await signIn(["harbor"]);
    const r = await whoami({ ...base(), identify: async () => ({ ok: false, reason: "not_a_member", note: "Left." }) as never });
    expect(r).toMatchObject({ ok: false, reason: "not_a_member" });
    expect(exitFor(r)).toBe(EXIT.notFound);
  });
});
