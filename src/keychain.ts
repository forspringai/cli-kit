// The OS keychain, without native dependencies: macOS `security`, Linux `secret-tool` (libsecret)
// when it is installed and a session bus is there. Secrets go in on stdin, never on the command
// line, where every user's `ps` would see them. Anything else, or a keychain that refuses (locked,
// over SSH, no session bus), and the kit keeps the tokens in the 0600 file instead.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import type { Env } from "./product.js";

export const KEYCHAIN_SERVICE = "ai.forspring.cli";

export type RunResult = { code: number; stdout: string };
export type Runner = (command: string, args: readonly string[], stdin?: string) => Promise<RunResult>;

export const run: Runner = (command, args, stdin) =>
  new Promise((resolve) => {
    let stdout = "";
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(command, [...args], { stdio: ["pipe", "pipe", "ignore"], timeout: 10_000 });
    } catch {
      resolve({ code: -1, stdout: "" });
      return;
    }
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (d: string) => {
      stdout += d;
    });
    child.on("error", () => resolve({ code: -1, stdout: "" }));
    child.on("close", (code) => resolve({ code: code ?? -1, stdout }));
    child.stdin?.on("error", () => {});
    child.stdin?.end(stdin ?? "");
  });

export interface SecretBackend {
  readonly name: "macos-keychain" | "secret-service";
  get(account: string): Promise<string | null>;
  /** True only when the value can be read back. */
  set(account: string, value: string): Promise<boolean>;
  delete(account: string): Promise<void>;
}

// Values are base64url, so nothing in them needs quoting in `security -i`'s command language.
const enc = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const dec = (s: string) => Buffer.from(s.trim(), "base64url").toString("utf8");
const SAFE = /^[A-Za-z0-9._\/-]+$/;

export function macosKeychain(runner: Runner = run, command = "/usr/bin/security"): SecretBackend {
  const backend: SecretBackend = {
    name: "macos-keychain",
    async get(account) {
      if (!SAFE.test(account)) return null;
      const r = await runner(command, ["find-generic-password", "-a", account, "-s", KEYCHAIN_SERVICE, "-w"]);
      return r.code === 0 && r.stdout.trim() ? dec(r.stdout) : null;
    },
    async set(account, value) {
      if (!SAFE.test(account)) return false;
      const line = `add-generic-password -U -a ${account} -s ${KEYCHAIN_SERVICE} -l forspring-cli -w ${enc(value)}\n`;
      const r = await runner(command, ["-i"], line);
      if (r.code !== 0) return false;
      return (await backend.get(account)) === value;
    },
    async delete(account) {
      if (!SAFE.test(account)) return;
      await runner(command, ["delete-generic-password", "-a", account, "-s", KEYCHAIN_SERVICE]);
    },
  };
  return backend;
}

export function secretService(runner: Runner = run, command = "secret-tool"): SecretBackend {
  const attrs = (account: string) => ["service", KEYCHAIN_SERVICE, "account", account];
  const backend: SecretBackend = {
    name: "secret-service",
    async get(account) {
      const r = await runner(command, ["lookup", ...attrs(account)]);
      return r.code === 0 && r.stdout.trim() ? dec(r.stdout) : null;
    },
    async set(account, value) {
      const r = await runner(command, ["store", "--label=Forspring CLI", ...attrs(account)], enc(value));
      if (r.code !== 0) return false;
      return (await backend.get(account)) === value;
    },
    async delete(account) {
      await runner(command, ["clear", ...attrs(account)]);
    },
  };
  return backend;
}

function onPath(name: string, env: Env): string | null {
  for (const dir of (env.PATH ?? "").split(delimiter)) {
    if (dir && existsSync(join(dir, name))) return join(dir, name);
  }
  return null;
}

/**
 * The keychain to use, or null for the file. `FORSPRING_CREDENTIALS_STORE=file` forces the file;
 * `=keychain` insists on a keychain where there is one. Windows keeps the file (its Credential
 * Manager has no command-line way in without a native module or a PowerShell add-on).
 */
export function detectKeychain(env: Env = process.env, platform: NodeJS.Platform = process.platform, runner: Runner = run): SecretBackend | null {
  const pref = env.FORSPRING_CREDENTIALS_STORE;
  if (pref === "file") return null;
  if (platform === "darwin" && existsSync("/usr/bin/security")) return macosKeychain(runner);
  if (platform === "linux" && env.DBUS_SESSION_BUS_ADDRESS) {
    const tool = onPath("secret-tool", env);
    if (tool) return secretService(runner, tool);
  }
  return null;
}
