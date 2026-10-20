export declare const EXIT: {
    readonly ok: 0;
    /** Generic failure, or the server failed. */
    readonly failure: 1;
    /** Invalid input: a schema or validation refusal, org_required. */
    readonly invalid: 2;
    readonly notFound: 3;
    /** Forbidden, including not signed in. */
    readonly forbidden: 4;
    /** The thing is in the wrong state for this (expired, suspended, not deployed). */
    readonly invalidState: 5;
    /** Someone else got there first. */
    readonly conflict: 6;
    readonly rateLimited: 7;
    /** A bad command line: unknown command or flag, a missing required flag. */
    readonly usage: 64;
};
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];
/** An HTTP failure: the status decides. */
export declare function exitForStatus(status: number): ExitCode;
/**
 * The suite's refusals (hub one-way-in.md "One vocabulary for refusals"), with the HTTP status a
 * server answers them at and the exit code a CLI ends with. The same numbers as
 * `@forspring/ui/refusals`' REFUSALS; a test holds them equal. Only the numbers live here: the
 * words are the product's or the package's.
 */
export declare const REFUSALS: {
    readonly not_signed_in: {
        readonly status: 401;
        readonly exit: 4;
    };
    readonly org_required: {
        readonly status: 400;
        readonly exit: 2;
    };
    readonly not_a_member: {
        readonly status: 404;
        readonly exit: 3;
    };
    readonly product_off: {
        readonly status: 403;
        readonly exit: 4;
    };
    readonly org_suspended: {
        readonly status: 403;
        readonly exit: 4;
    };
    readonly role_too_low: {
        readonly status: 403;
        readonly exit: 4;
    };
    readonly org_mismatch: {
        readonly status: 403;
        readonly exit: 4;
    };
    readonly account_unavailable: {
        readonly status: 503;
        readonly exit: 1;
    };
};
export type RefusalReason = keyof typeof REFUSALS;
export declare const isRefusalReason: (s: unknown) => s is RefusalReason;
/** The exit code for a refusal reason: the suite's table, then the kit's, else 1. */
export declare function exitForReason(reason: unknown): ExitCode;
/**
 * The suite's one refusal body (SiteSpring D44, e2e 2026-10-15): `reason` the stable word, `note`
 * what happened, `fix` what to do. Anything else rides along (`orgs`, `org`).
 */
export type Refusal<R extends string = string> = {
    readonly ok: false;
    readonly reason: R;
    readonly note: string;
    readonly fix?: string;
    readonly [extra: string]: unknown;
};
export declare function refusal<R extends string>(reason: R, note: string, fix?: string, extra?: Record<string, unknown>): Refusal<R>;
/** The exit code for any result: `ok: false` exits by its reason; anything else is 0. */
export declare function exitFor(result: unknown): ExitCode;
