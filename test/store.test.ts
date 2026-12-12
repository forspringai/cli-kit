import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detectKeychain, macosKeychain, secretService, type Runner, type SecretBackend } from "../src/keychain.js";
import { CredentialStore, type ProfileMeta } from "../src/store.js";

const meta = (org: string): ProfileMeta => ({
  product: "sitespring",
  org,
  org_name: org,
  resource: `https://api.sitespring.app/o/${org}`,
  client_id: "sitespring-cli",
  issuer: "https://account.forspring.ai",
  access_expires_at: 1,
  grant_expires_at: 2,
  created_at: "2026-10-20T00:00:00.000Z",
});

function memoryKeychain(works = true): SecretBackend & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    name: "macos-keychain",
    items,
    get: async (a) => items.get(a) ?? null,
    set: async (a, v) => {
      if (works) items.set(a, v);
      return works;
    },
    delete: async (a) => void items.delete(a),
  };
}

describe("CredentialStore", () => {
  it("keeps the tokens in the keychain and only what is not secret in the file", async () => {
    const env = { FORSPRING_CONFIG_DIR: mkdtempSync(join(tmpdir(), "cli-kit-")) };
    const keychain = memoryKeychain();
    const store = new CredentialStore({ env, keychain });
    const p = await store.put(meta("harbor"), { access_token: "fat_a", refresh_token: "frt_a" });
    expect(p.storage).toBe("macos-keychain");
    const file = readFileSync(join(env.FORSPRING_CONFIG_DIR, "credentials.json"), "utf8");
    expect(file).not.toMatch(/fat_|frt_/);
    expect(await store.tokens(store.get("sitespring", "harbor")!)).toEqual({ access_token: "fat_a", refresh_token: "frt_a" });
    await store.remove("sitespring", "harbor");
    expect(keychain.items.size).toBe(0);
  });

  it("falls back to the file when the keychain refuses", async () => {
    const env = { FORSPRING_CONFIG_DIR: mkdtempSync(join(tmpdir(), "cli-kit-")) };
    const store = new CredentialStore({ env, keychain: memoryKeychain(false) });
    expect((await store.put(meta("harbor"), { access_token: "fat_a", refresh_token: "frt_a" })).storage).toBe("file");
    expect(await store.tokens(store.get("sitespring", "harbor")!)).toEqual({ access_token: "fat_a", refresh_token: "frt_a" });
  });

  it("loses nothing when many writers put at once", async () => {
    const env = { FORSPRING_CONFIG_DIR: mkdtempSync(join(tmpdir(), "cli-kit-")) };
    const orgs = Array.from({ length: 12 }, (_, i) => `org-${i}`);
    await Promise.all(orgs.map((o) => new CredentialStore({ env, keychain: null }).put(meta(o), { access_token: "fat", refresh_token: "frt" })));
    expect(new CredentialStore({ env, keychain: null }).list("sitespring").map((p) => p.org).sort()).toEqual(orgs.sort());
  });
});

describe("keychains", () => {
  function recorder(answers: Record<string, string> = {}): Runner & { calls: { command: string; args: readonly string[]; stdin?: string }[] } {
    const calls: { command: string; args: readonly string[]; stdin?: string }[] = [];
    const store = new Map<string, string>();
    const run = (async (command: string, args: readonly string[], stdin?: string) => {
      calls.push({ command, args, ...(stdin === undefined ? {} : { stdin }) });
      if (args[0] === "-i" && stdin) {
        const m = / -a (\S+) .* -w (\S+)\n$/.exec(stdin);
        if (m) store.set(m[1]!, m[2]!);
        return { code: 0, stdout: "" };
      }
      if (args[0] === "store") {
        store.set(args[args.length - 1]!, stdin ?? "");
        return { code: 0, stdout: "" };
      }
      if (args[0] === "find-generic-password") return { code: store.has(args[2]!) ? 0 : 44, stdout: `${store.get(args[2]!) ?? ""}\n` };
      if (args[0] === "lookup") return { code: store.has(args[4]!) ? 0 : 1, stdout: store.get(args[4]!) ?? answers.lookup ?? "" };
      return { code: 0, stdout: "" };
    }) as Runner & { calls: typeof calls };
    run.calls = calls;
    return run;
  }

  it("macOS: the secret goes in on stdin to security -i, never in argv, and reads back", async () => {
    const run = recorder();
    const k = macosKeychain(run);
    expect(await k.set("sitespring/harbor", '{"access_token":"fat_x"}')).toBe(true);
    expect(run.calls.every((c) => !c.args.join(" ").includes("fat_x") && !c.args.join(" ").includes(Buffer.from('{"access_token":"fat_x"}').toString("base64url")))).toBe(true);
    expect(await k.get("sitespring/harbor")).toBe('{"access_token":"fat_x"}');
    expect(await k.set("bad account; rm -rf", "x")).toBe(false);
  });

  it("Linux: secret-tool store reads the secret from stdin", async () => {
    const run = recorder();
    const k = secretService(run);
    expect(await k.set("sitespring/harbor", "s3cret")).toBe(true);
    expect(run.calls.every((c) => !c.args.includes("s3cret"))).toBe(true);
    expect(await k.get("sitespring/harbor")).toBe("s3cret");
  });

  it("uses the file when asked, on Windows, and on Linux without a session bus", () => {
    expect(detectKeychain({ FORSPRING_CREDENTIALS_STORE: "file" }, "darwin")).toBeNull();
    expect(detectKeychain({}, "win32")).toBeNull();
    expect(detectKeychain({ PATH: "/usr/bin" }, "linux")).toBeNull();
  });
});
