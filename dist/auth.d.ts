import { type Refusal } from "./exit.js";
import { type OrgSource } from "./org.js";
import { type ProductOptions } from "./product.js";
import { CredentialStore, type Storage } from "./store.js";
/** Refresh this long before the access token runs out, so a request never carries a dying one. */
export declare const REFRESH_MARGIN_MS = 60000;
/** Account D-39: a CLI grant lives 30 days from approval, refresh does not extend it. */
export declare const GRANT_TTL_MS: number;
type StoreOption = {
    readonly store?: CredentialStore;
};
export type LoginOptions = ProductOptions & StoreOption & {
    /** Shown at the account: "SiteSpring CLI · peter-mbp". Defaults to the hostname. */
    readonly deviceName?: string;
    /** false never opens a browser (`--no-browser`). Otherwise only with a display and no SSH. */
    readonly open?: boolean;
    /** `<api>/o/<org>` to pin the sign-in to one org; by default the person ticks the orgs. */
    readonly resource?: string;
    /** Where the code and link are printed; stderr by default, so stdout stays the result. */
    readonly print?: (text: string) => void;
    readonly sleep?: (ms: number) => Promise<void>;
    readonly signal?: AbortSignal;
};
export type SignedInOrg = {
    readonly org: string;
    readonly org_name: string;
    readonly resource: string;
    readonly storage: Storage;
};
export type LoginResult = {
    readonly ok: true;
    readonly product: string;
    readonly orgs: readonly SignedInOrg[];
    readonly expires_at: string;
    readonly note: string;
} | Refusal;
export declare function login(o: LoginOptions): Promise<LoginResult>;
/**
 * A credential the product keeps itself, in its own file, during the move to the account
 * (SiteSpring's `ss_` profiles). It takes part in the org resolution like the account's sign-ins;
 * the account's wins for the same org.
 */
export type LegacyCredential = {
    readonly org: string;
    readonly org_name?: string;
    readonly token: string;
    readonly from: string;
};
export type CredentialOptions = ProductOptions & StoreOption & {
    /** The `--org` given on this command (`takeOrgFlag`). */
    readonly org?: string | undefined;
    readonly legacy?: readonly LegacyCredential[];
};
export type OrgFrom = OrgSource | "key" | "only";
export type Credential = {
    readonly ok: true;
    /** What goes in `Authorization: Bearer`. */
    readonly token: string;
    /** `env`: <PRODUCT>_API_KEY. `account`: a sign-in at the account. `legacy`: the product's own. */
    readonly kind: "env" | "account" | "legacy";
    /** Where the token came from: the variable, "account", or the legacy credential's `from`. */
    readonly from: string;
    /** The org this command acts in; null for a key that names its own (the server knows it). */
    readonly org: string | null;
    readonly org_name: string | null;
    readonly org_from: OrgFrom | null;
    readonly org_file?: string;
    /** For an account sign-in: when this access token and the grant run out (ISO). */
    readonly expires_at?: string;
    readonly grant_expires_at?: string;
    readonly storage?: Storage;
};
export type OrgListing = {
    readonly org: string;
    readonly org_name: string;
};
/**
 * The credential and org this invocation acts with (hub D-99 item 4):
 *
 *   <PRODUCT>_API_KEY, when set, always wins: a key names its own org, and a named org that
 *   disagrees is the server's `org_mismatch`, not ignored. Otherwise the org named by --org,
 *   <PRODUCT>_ORG, FORSPRING_ORG or .forspring.json picks the sign-in; with none named, the only
 *   org signed in to; with several, `org_required` listing them.
 */
export declare function credentialFor(o: CredentialOptions): Promise<Credential | Refusal>;
export type LogoutOptions = ProductOptions & StoreOption & {
    readonly org?: string | undefined;
    readonly all?: boolean;
};
export type LogoutResult = {
    readonly ok: true;
    readonly signed_out: readonly {
        org: string;
        org_name: string;
        revoked: boolean;
    }[];
    readonly note: string;
} | Refusal;
/**
 * Signs out of the named org, or the only one, or every one with `all`, revoking each grant at the
 * account first: a token left behind in a deleted file is still a token. A product with its own
 * credentials (legacy) signs those out itself.
 */
export declare function logout(o: LogoutOptions): Promise<LogoutResult>;
/** What the product's own API says about the credential: the person and the role (hub D-99). */
export type Identity = {
    readonly person?: string | null;
    readonly role?: string | null;
    readonly [k: string]: unknown;
};
export type WhoamiOptions = CredentialOptions & {
    /** Asks the product's API who the credential is. The account does not tell a CLI that. */
    readonly identify?: (credential: Credential) => Promise<Identity | Refusal>;
};
export type WhoamiResult = {
    readonly ok: true;
    readonly product: string;
    readonly person: string | null;
    readonly org: string | null;
    readonly org_name: string | null;
    readonly org_from: OrgFrom | null;
    readonly org_file?: string;
    readonly role: string | null;
    readonly credential: {
        kind: Credential["kind"];
        from: string;
        storage?: Storage;
        expires_at?: string;
        grant_expires_at?: string;
    };
    readonly signed_in: readonly OrgListing[];
    readonly [k: string]: unknown;
} | Refusal;
/** Who this CLI acts as, in which org, where that came from, and until when. Never prints a token. */
export declare function whoami(o: WhoamiOptions): Promise<WhoamiResult>;
export {};
