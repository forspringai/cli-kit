import { type SecretBackend } from "./keychain.js";
import type { Env } from "./product.js";
export declare const FILE_VERSION = 1;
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
export type Tokens = {
    readonly access_token: string;
    readonly refresh_token: string;
};
type FileShape = {
    version: number;
    profiles: Record<string, Profile>;
    [k: string]: unknown;
};
export declare const profileKey: (product: string, org: string) => string;
export declare function configDir(env?: Env): string;
export declare class CredentialStore {
    readonly dir: string;
    readonly file: string;
    readonly keychain: SecretBackend | null;
    constructor(o?: {
        env?: Env;
        keychain?: SecretBackend | null;
    });
    read(): FileShape;
    /** Every sign-in for one product, by org. */
    list(product: string): Profile[];
    get(product: string, org: string): Profile | null;
    tokens(p: Profile): Promise<Tokens | null>;
    private write;
    /** Runs `fn` holding the store's lock: one writer at a time across processes. */
    withLock<T>(fn: () => Promise<T>): Promise<T>;
    /** Stores a sign-in, the tokens in the keychain when it takes them. Call inside `withLock`. */
    putLocked(meta: ProfileMeta, tokens: Tokens): Promise<Profile>;
    put(meta: ProfileMeta, tokens: Tokens): Promise<Profile>;
    removeLocked(product: string, org: string): Promise<void>;
    remove(product: string, org: string): Promise<void>;
}
export {};
