// Exit codes and the refusal vocabulary, the suite's (hub suite-standards §6, D-99; SiteSpring SPEC
// D36). A script or an agent branches on why a command failed without parsing its output: the
// output is the same, only the code says which kind of failure it was.

export const EXIT = {
  ok: 0,
  /** Generic failure, or the server failed. */
  failure: 1,
  /** Invalid input: a schema or validation refusal, org_required. */
  invalid: 2,
  notFound: 3,
  /** Forbidden, including not signed in. */
  forbidden: 4,
  /** The thing is in the wrong state for this (expired, suspended, not deployed). */
  invalidState: 5,
  /** Someone else got there first. */
  conflict: 6,
  rateLimited: 7,
  /** A bad command line: unknown command or flag, a missing required flag. */
  usage: 64,
} as const;

export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/** An HTTP failure: the status decides. */
export function exitForStatus(status: number): ExitCode {
  if (status >= 200 && status < 300) return EXIT.ok;
  if (status === 400 || status === 422) return EXIT.invalid;
  if (status === 401 || status === 403) return EXIT.forbidden;
  if (status === 404) return EXIT.notFound;
  if (status === 409) return EXIT.conflict;
  if (status === 429) return EXIT.rateLimited;
  return EXIT.failure;
}

/**
 * The suite's refusals (hub one-way-in.md "One vocabulary for refusals"), with the HTTP status a
 * server answers them at and the exit code a CLI ends with. The same numbers as
 * `@forspring/ui/refusals`' REFUSALS; a test holds them equal. Only the numbers live here: the
 * words are the product's or the package's.
 */
export const REFUSALS = {
  not_signed_in: { status: 401, exit: 4 },
  org_required: { status: 400, exit: 2 },
  not_a_member: { status: 404, exit: 3 },
  product_off: { status: 403, exit: 4 },
  org_suspended: { status: 403, exit: 4 },
  role_too_low: { status: 403, exit: 4 },
  org_mismatch: { status: 403, exit: 4 },
  account_unavailable: { status: 503, exit: 1 },
} as const satisfies Record<string, { status: number; exit: ExitCode }>;

export type RefusalReason = keyof typeof REFUSALS;

export const isRefusalReason = (s: unknown): s is RefusalReason => typeof s === "string" && Object.hasOwn(REFUSALS, s);

/**
 * The device flow's own errors (RFC 8628 §3.5) and the kit's local reasons, mapped on purpose. A
 * product adds its own reasons to its own table and falls back to `exitForReason`.
 */
const LOCAL_EXIT: Readonly<Record<string, ExitCode>> = {
  access_denied: EXIT.forbidden,
  expired_token: EXIT.invalidState,
  invalid_client: EXIT.invalid,
  invalid_target: EXIT.invalid,
  invalid_request: EXIT.invalid,
  slow_down: EXIT.rateLimited,
  invalid_org: EXIT.invalid,
  invalid_api_url: EXIT.invalid,
  no_display: EXIT.failure,
  store_failed: EXIT.failure,
};

/** The exit code for a refusal reason: the suite's table, then the kit's, else 1. */
export function exitForReason(reason: unknown): ExitCode {
  if (isRefusalReason(reason)) return REFUSALS[reason].exit;
  if (typeof reason === "string" && Object.hasOwn(LOCAL_EXIT, reason)) return LOCAL_EXIT[reason] as ExitCode;
  return EXIT.failure;
}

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

export function refusal<R extends string>(reason: R, note: string, fix?: string, extra: Record<string, unknown> = {}): Refusal<R> {
  return { ok: false, reason, note, ...(fix === undefined ? {} : { fix }), ...extra };
}

/** The exit code for any result: `ok: false` exits by its reason; anything else is 0. */
export function exitFor(result: unknown): ExitCode {
  if (result === null || typeof result !== "object" || Array.isArray(result)) return EXIT.ok;
  const r = result as Record<string, unknown>;
  if (r.ok !== false) return EXIT.ok;
  if (typeof r.exit === "number") return r.exit as ExitCode;
  return exitForReason(r.reason);
}
