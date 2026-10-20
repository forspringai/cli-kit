import type { Env } from "./product.js";
export declare const KEYCHAIN_SERVICE = "ai.forspring.cli";
export type RunResult = {
    code: number;
    stdout: string;
};
export type Runner = (command: string, args: readonly string[], stdin?: string) => Promise<RunResult>;
export declare const run: Runner;
export interface SecretBackend {
    readonly name: "macos-keychain" | "secret-service";
    get(account: string): Promise<string | null>;
    /** True only when the value can be read back. */
    set(account: string, value: string): Promise<boolean>;
    delete(account: string): Promise<void>;
}
export declare function macosKeychain(runner?: Runner, command?: string): SecretBackend;
export declare function secretService(runner?: Runner, command?: string): SecretBackend;
/**
 * The keychain to use, or null for the file. `FORSPRING_CREDENTIALS_STORE=file` forces the file;
 * `=keychain` insists on a keychain where there is one. Windows keeps the file (its Credential
 * Manager has no command-line way in without a native module or a PowerShell add-on).
 */
export declare function detectKeychain(env?: Env, platform?: NodeJS.Platform, runner?: Runner): SecretBackend | null;
