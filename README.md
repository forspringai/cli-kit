# @forspring/cli-kit

What every Forspring product CLI does the same way (hub D-99, D-104, one-way-in.md "Agents: CLI"):
sign in at the Forspring account with the device flow, keep the sign-ins in one place shared by every
product's CLI, decide which org a command acts in, say who the CLI is (`whoami`), and end with the
suite's exit codes and refusals. No runtime dependencies; Node 20+ and Bun (including
`bun build --compile`).

Decisions for this repo: `docs/decisions.md` (K-n).

## Install

By git tag, as the suite takes `@forspring/ui`; each product pins a version and upgrades on purpose:

```
pnpm add github:forspringai/cli-kit#v0.1.0
```

`dist/` is checked in, so installing runs no build. The repo is public (K-1), so Workers Builds,
GitHub Actions and Google Cloud install it with no token.

## The contract

```ts
import { login, logout, credentialFor, whoami, takeOrgFlag, emit, wantsJson, exitFor } from "@forspring/cli-kit";

const { argv, org } = takeOrgFlag(process.argv, ["auth"]); // --org anywhere, for every command
const product = { product: "sitespring", productName: "SiteSpring", command: "sitespring" };

await login({ ...product, open: true });              // auth login
await logout({ ...product, org, all: false });          // auth logout [--org x | --all]
const c = await credentialFor({ ...product, org });     // before every API call
if (!c.ok) process.exitCode = emit(c, { json: wantsJson(argv) });
else fetch(url, { headers: { authorization: `Bearer ${c.token}` } });
await whoami({ ...product, org, identify: async (c) => askMyApi(c.token) });
```

Every function returns a result, never throws for a refusal: `{ ok: true, ... }` or the suite's
refusal body `{ ok: false, reason, note, fix, ...extra }`. `emit(result, { json })` prints it (JSON
to stdout, or text; a refusal's text to stderr) and returns the exit code; `exitFor(result)` gives
the code alone.

### `login({ product, deviceName?, open?, resource? })`

`POST https://account.forspring.ai/oauth/device_authorization` with `client_id=<product>-cli` and
`device_name` (the hostname by default). Prints the code and the link to stderr; opens a browser only
when there is a display and no SSH session and no `CI` (`open: false` never does). The person opens
`https://account.forspring.ai/device`, sees "SiteSpring CLI · peter-mbp wants to act as you in:",
ticks orgs and approves. The kit polls per RFC 8628 (`authorization_pending`, `slow_down` adds 5
seconds, `access_denied`, `expired_token`; three network failures in a row end it). The answer has
one grant per ticked org (`org_tokens`, D-100); the kit stores one profile per org. Signing in again
to an org revokes the grant it replaces. `resource: "<api>/o/<org>"` pins the sign-in to one org.

Result: `{ ok: true, product, orgs: [{ org, org_name, resource, storage }], expires_at, note }`.

### `credentialFor({ product, org?, legacy? })`

The token for this command and the org it acts in:

| Order | Credential and org |
|---|---|
| 0 | `<PRODUCT>_API_KEY` set: that key, always. It names its own org; an org named below is passed on, and one that disagrees is the server's `org_mismatch` |
| 1 | `--org` (`takeOrgFlag`) |
| 2 | `<PRODUCT>_ORG`, then `FORSPRING_ORG` |
| 3 | `.forspring.json` (`{"org": "<org>"}`) in this directory or the nearest parent that names one |
| 4 | The only org signed in to |
| – | Several and none named: `org_required` with `orgs: [{ org, org_name }]` and the three ways to name one. Nothing stored: `not_signed_in` with the login command. Named but not signed in there: `not_signed_in` listing the orgs that are. Never a prompt. |

There is no `auth use` and no machine-wide current org (D-99 item 4).

An access token lives an hour. The kit refreshes it a minute before it runs out, under a lock across
processes: it re-reads the store first and uses a token another process already refreshed, so a
spent refresh token is never presented again (the account revokes the whole grant on a replay after
30 seconds). The rotated pair is stored before the new token is returned. `invalid_grant` (revoked
at the account, the person left the org) removes the profile and answers `not_signed_in`; an account
that cannot be reached is `account_unavailable` and keeps the profile. A grant ends 30 days after
approval whatever happens; then `auth login` again (CI uses a service account key instead).

`legacy`: credentials a product still keeps itself during the move (SiteSpring's `ss_` keys in
`~/.sitespring/credentials.json`), as `[{ org, org_name?, token, from }]`. They count in the
resolution like the account's sign-ins, and the account's wins for the same org.

Result: `{ ok: true, token, kind: "env" | "account" | "legacy", from, org, org_name, org_from,
org_file?, expires_at?, grant_expires_at?, storage? }`. `org_from` is `--org`, `<PRODUCT>_ORG`,
`FORSPRING_ORG`, `.forspring.json`, `key` or `only`.

### `logout({ product, org?, all? })`

Revokes each grant at the account (`POST /oauth/revoke`), then removes its profile: a token left in a
deleted file is still a token. With several sign-ins and none named, `org_required`. Signs out of the
account's sign-ins only; a product signs its legacy keys out itself.

### `whoami({ product, org?, identify? })`

`{ ok: true, product, person, org, org_name, org_from, org_file?, role, credential: { kind, from,
storage?, expires_at?, grant_expires_at? }, signed_in: [{ org, org_name }] }`. Never a token. The
account tells a CLI nothing about who it is (the token is opaque and only products can verify it), so
`person` and `role` come from `identify`, the product's own call to its API (SiteSpring's
`/api/caller`); whatever else `identify` returns rides along, and a refusal from it is passed on.

### Exit codes and refusals

`EXIT`, `exitForStatus`, `exitForReason`, `exitFor`, `refusal`, and `REFUSALS` (status and exit code
per reason, held equal to `@forspring/ui/refusals` by a test). `@forspring/cli-kit/exit` imports
them alone.

| Code | Meaning |
|---|---|
| 0 | ok |
| 1 | failure, or the server failed; `account_unavailable` |
| 2 | invalid input; `org_required` |
| 3 | not found; `not_a_member` |
| 4 | forbidden, including not signed in; `not_signed_in`, `product_off`, `org_suspended`, `role_too_low`, `org_mismatch`, `access_denied` |
| 5 | invalid state; `expired_token` |
| 6 | conflict |
| 7 | rate limited; `slow_down` |
| 64 | usage |

## Where sign-ins are kept

`~/.forspring/credentials.json` (`FORSPRING_CONFIG_DIR` moves the directory), file 0600 in a 0700
directory, shared by every product's CLI. Version 1:

```json
{
  "version": 1,
  "profiles": {
    "sitespring/harbor": {
      "product": "sitespring", "org": "harbor", "org_name": "Harbor",
      "resource": "https://api.sitespring.app/o/harbor",
      "client_id": "sitespring-cli", "issuer": "https://account.forspring.ai",
      "access_expires_at": 1792000000000, "grant_expires_at": 1794000000000,
      "created_at": "2026-10-20T08:00:00.000Z", "device_name": "peter-mbp",
      "storage": "macos-keychain"
    }
  }
}
```

With `storage: "file"` the profile also holds `access_token` and `refresh_token`. Otherwise they are
in the OS keychain, service `ai.forspring.cli`, account `<product>/<org>`, the value base64url of
`{"access_token": "...", "refresh_token": "..."}`:

| Where | Keychain | How |
|---|---|---|
| macOS | the login keychain | `/usr/bin/security`; the secret is written through `security -i` on stdin, never on the command line |
| Linux | Secret Service (GNOME Keyring, KWallet) | `secret-tool`, when installed and `DBUS_SESSION_BUS_ADDRESS` is set; the secret on stdin |
| Windows, containers, SSH boxes, CI | none | the file |

A keychain write is read back before it counts; one that fails (locked, no session) leaves the tokens
in the file. `FORSPRING_CREDENTIALS_STORE=file` forces the file. A profile is used only with the
issuer that made it, so `FORSPRING_ACCOUNT_URL` (another account, for tests) never receives
production tokens.

Writers take `~/.forspring/credentials.lock` (created exclusively; older than 30 seconds is stale),
re-read, change, write a temporary file and rename it over. A port to another language (DataSpring's
Python CLI) must do the same to share the file.

## Variables

| Variable | Means |
|---|---|
| `<PRODUCT>_API_KEY` | A key (`fpk_`, `fsa_`, or the product's own): wins over every sign-in |
| `<PRODUCT>_ORG`, `FORSPRING_ORG` | The org for this command |
| `<PRODUCT>_API_URL` | The product's API (the product's to read; `envNames(product).apiUrl`) |
| `FORSPRING_ACCOUNT_URL` | Another account (https, or http on localhost) |
| `FORSPRING_CONFIG_DIR` | Another directory than `~/.forspring` |
| `FORSPRING_CREDENTIALS_STORE` | `file` to keep the keychain out |
| `FORSPRING_FORMAT` | `json` makes `wantsJson` true |

## Trying it

```
node dist/bin.js login  --product sitespring       # or: forspring-cli-kit auth login --product sitespring
node dist/bin.js whoami --product sitespring --json
node dist/bin.js token  --product sitespring | …    # the access token, only into a pipe
node dist/bin.js logout --product sitespring --all
```

## Tests

`pnpm test`: unit tests against a fake account that behaves as the account's code does (device flow,
rotation with replay detection, revocation). `pnpm test:live`: asks the real account for a device
code and checks the answer; nobody approves it, so it lapses after ten minutes and makes no grant.
`pnpm check`: typecheck, tests, build, and `dist/` matching the source.

## Adopting it, product by product

Each product's CLI keeps its own commands and API calls; the kit replaces its sign-in, storage and org
resolution. During the move (account D-39 "During the move") the product's API accepts its own keys
and the account's (`fat_`, `fpk_`, `fsa_`) side by side; the CLI follows the same rule.

**SiteSpring** (`packages/cli`, first; its API verifies account tokens since SPEC D48):

1. `pnpm --filter @sitespring/cli add github:forspringai/cli-kit#v0.1.0`.
2. `runtime/org.ts`: `takeOrgFlag` and `namedOrg` from the kit; `chooseCredential` becomes async
   over `credentialFor({ product: "sitespring", productName: "SiteSpring", org, legacy })`, with
   `legacy` built from `~/.sitespring/credentials.json` (`{ org: org_id, org_name, token: api_key,
   from: "~/.sitespring/credentials.json" }`). `SITESPRING_API_KEY` keeps winning; the kit already
   does that.
3. `runtime/run.ts`: `credentialHeaders` awaits it; `SITESPRING_ACCESS_TOKEN` stays the fallback
   when the result is `not_signed_in`.
4. `local/auth.ts`: `auth login` calls the kit's `login`; `--key` keeps storing in
   `~/.sitespring` as today. `auth logout` calls the kit's `logout`, then revokes and removes the
   legacy profiles as today. `whoami` and `auth status` call the kit's `whoami` with `identify`
   reading `/api/caller`.
5. Tests: the kit's fake account pattern for login; a stored `ss_` profile and `SITESPRING_API_KEY`
   still resolving; `org_required` across both stores.
6. Later, once no `ss_` CLI keys are in use: drop `legacy` and `~/.sitespring/credentials.json`.

**PulseSpring** (`src/cli/auth.ts`, `credentials.ts`, `org.ts`): the same steps; its stored keys by
org slug become `legacy`; `auth logout` revokes at the account; the profiles and `auth use` are gone
already or go now (one-way-in "PulseSpring").

**DataSpring** (Python, `backend/cli/auth.py`): no TypeScript to import. Port the contract, not the
code: the same device flow against the account with `client_id=dataspring-cli`, the same file,
format, lock and keychain service (Python's `keyring` is acceptable there: same service and account
names), the same resolution order and refusals. The tests in `test/` are the conformance list.

**AppSpring**: built on the kit from the start.
