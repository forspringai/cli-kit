// Where sign-ins are kept: ~/.forspring/credentials.json, shared by every product CLI, readable by
// you alone (file 0600, directory 0700). One profile per product and org. The tokens themselves go to
// the OS keychain where there is one (keychain.ts) and the file then holds only what is not secret;
// otherwise they are in the file. Every change is a locked read-modify-write and an atomic rename, so
// two CLIs on one machine never lose each other's sign-ins or a rotated refresh token.
import { chmodSync, closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { detectKeychain, type SecretBackend } from "./keychain.js";
import type { Env } from "./product.js";

export const FILE_VERSION = 1;

export type Storage = "file" | SecretBackend["name"];

/** One sign-in: a grant at the account for one product in one org (account D-39). */
export type Profile = {
  readonly product: string;
  readonly org: string;
  readonly org_name: string;
  /** The grant's audience: `<product api>/o/<org>`. */
  readonly resource: string;
  readonly client_id: string;
  /** The account that issued it. A token is only ever sent back there. */
  readonly issuer: string;
  /** When the access token stops working (ms since the epoch). */
  readonly access_expires_at: number;
  /** When the grant ends and the person signs in again (30 days from approval, account D-39). */
  readonly grant_expires_at: number;
  readonly created_at: string;
  readonly device_name?: string;
  readonly storage: Storage;
  /** Only when `storage` is "file". */
  readonly access_token?: string;
  readonly refresh_token?: string;
};

export type ProfileMeta = Omit<Profile, "storage" | "access_token" | "refresh_token">;
export type Tokens = { readonly access_token: string; readonly refresh_token: string };

type FileShape = { version: number; profiles: Record<string, Profile>; [k: string]: unknown };

export const profileKey = (product: string, org: string) => `${product}/${org}`;

export function configDir(env: Env = process.env): string {
  const d = env.FORSPRING_CONFIG_DIR;
  return d && d.length > 0 ? d : join(homedir(), ".forspring");
}

const LOCK_STALE_MS = 30_000;
const LOCK_WAIT_MS = 15_000;

export class CredentialStore {
  readonly dir: string;
  readonly file: string;
  readonly keychain: SecretBackend | null;

  constructor(o: { env?: Env; keychain?: SecretBackend | null } = {}) {
    this.dir = configDir(o.env);
    this.file = join(this.dir, "credentials.json");
    this.keychain = o.keychain === undefined ? detectKeychain(o.env) : o.keychain;
  }

  read(): FileShape {
    try {
      const parsed = JSON.parse(readFileSync(this.file, "utf8")) as Partial<FileShape>;
      const profiles = parsed.profiles && typeof parsed.profiles === "object" ? parsed.profiles : {};
      return { ...parsed, version: typeof parsed.version === "number" ? parsed.version : FILE_VERSION, profiles };
    } catch {
      return { version: FILE_VERSION, profiles: {} };
    }
  }

  /** Every sign-in for one product, by org. */
  list(product: string): Profile[] {
    return Object.values(this.read().profiles).filter((p) => p.product === product);
  }

  get(product: string, org: string): Profile | null {
    return this.read().profiles[profileKey(product, org)] ?? null;
  }

  async tokens(p: Profile): Promise<Tokens | null> {
    if (p.storage === "file") return p.access_token && p.refresh_token ? { access_token: p.access_token, refresh_token: p.refresh_token } : null;
    if (this.keychain === null || this.keychain.name !== p.storage) return null;
    const raw = await this.keychain.get(profileKey(p.product, p.org));
    if (raw === null) return null;
    try {
      const t = JSON.parse(raw) as Partial<Tokens>;
      return typeof t.access_token === "string" && typeof t.refresh_token === "string" ? { access_token: t.access_token, refresh_token: t.refresh_token } : null;
    } catch {
      return null;
    }
  }

  private write(data: FileShape): void {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    if (Object.keys(data.profiles).length === 0 && Object.keys(data).every((k) => k === "version" || k === "profiles")) {
      rmSync(this.file, { force: true });
      return;
    }
    const tmp = `${this.file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    writeFileSync(tmp, `${JSON.stringify({ ...data, version: FILE_VERSION }, null, 2)}\n`, { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, this.file);
  }

  /** Runs `fn` holding the store's lock: one writer at a time across processes. */
  async withLock<T>(fn: () => Promise<T>): Promise<T> {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const lock = join(this.dir, "credentials.lock");
    const deadline = Date.now() + LOCK_WAIT_MS;
    for (;;) {
      try {
        closeSync(openSync(lock, "wx", 0o600));
        break;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
        try {
          if (Date.now() - statSync(lock).mtimeMs > LOCK_STALE_MS) rmSync(lock, { force: true });
        } catch {
          // Gone between the two calls: try again.
        }
        if (Date.now() > deadline) throw new Error(`cli-kit: ${lock} is held by another process; remove it if none is running`);
        await new Promise((r) => setTimeout(r, 25 + Math.random() * 50));
      }
    }
    try {
      return await fn();
    } finally {
      rmSync(lock, { force: true });
    }
  }

  /** Stores a sign-in, the tokens in the keychain when it takes them. Call inside `withLock`. */
  async putLocked(meta: ProfileMeta, tokens: Tokens): Promise<Profile> {
    const key = profileKey(meta.product, meta.org);
    let profile: Profile = { ...meta, storage: "file", ...tokens };
    if (this.keychain !== null && (await this.keychain.set(key, JSON.stringify(tokens)))) profile = { ...meta, storage: this.keychain.name };
    const data = this.read();
    const before = data.profiles[key];
    data.profiles[key] = profile;
    this.write(data);
    if (before && before.storage !== "file" && profile.storage === "file" && this.keychain) await this.keychain.delete(key);
    return profile;
  }

  async put(meta: ProfileMeta, tokens: Tokens): Promise<Profile> {
    return this.withLock(() => this.putLocked(meta, tokens));
  }

  async removeLocked(product: string, org: string): Promise<void> {
    const key = profileKey(product, org);
    const data = this.read();
    const before = data.profiles[key];
    if (!before) return;
    delete data.profiles[key];
    this.write(data);
    if (before.storage !== "file" && this.keychain) await this.keychain.delete(key);
  }

  async remove(product: string, org: string): Promise<void> {
    return this.withLock(() => this.removeLocked(product, org));
  }
}
