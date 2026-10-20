# Decisions

The suite-level ones are in the hub (`forspringai/forspring` `docs/decisions.md`): D-99 (one way
in), D-100 (several orgs, one grant each), D-104 (agent credentials at the account). These are the
kit's own, taken 2026-10-20 in hub tick qb4. Each is reversible.

## K-1 — Its own repo, public, MIT

`forspringai/cli-kit`, not part of `forspringai/ui`: ui is the suite's look, this is its terminal
behaviour, and a CLI should not install fonts. Public for the reason ui is (ui D-11): every product's
build (Workers Builds, GitHub Actions, Google Cloud) installs it by git tag with no token, and the
code is in every CLI binary customers download anyway. It holds no secrets. MIT, Writeflow ApS, as
ui. Made private again, every consumer would need a token in its build or a vendored copy.

## K-2 — No runtime dependencies; `dist/` checked in

Node 20+ built-ins and the global `fetch` only, so `bun build --compile` takes it whole and it adds
nothing to a product's supply chain. `@forspring/ui` is a dev dependency only, to hold `REFUSALS`'
numbers equal. `dist/` is committed so a git-tag install runs no build (pnpm and npm differ on
preparing git dependencies).

## K-3 — Results, not exceptions

Every call answers `{ ok: true, ... }` or the suite's refusal body `{ ok: false, reason, note, fix }`,
so `--json` prints it as is and `exitFor` turns it into the exit code. The device flow's RFC 8628
errors keep their names (`access_denied` exits 4, `expired_token` 5, `slow_down` 7).

## K-4 — The keychain through the OS's own commands, else the file

macOS `security` (secret written through `security -i` on stdin, so it is never in a process
listing) and Linux `secret-tool` when a session bus is there; a write is read back before it counts.
Windows, containers, SSH boxes and CI use `~/.forspring/credentials.json` at 0600: Windows' Credential
Manager has no command-line way in without a native module. The file always holds the profile's
non-secret fields, so listing orgs never touches the keychain.

## K-5 — One profile per product and org, shared file, locked writes

`~/.forspring/credentials.json`, keyed `<product>/<org>`. One login per product (the device flow's
client is `<product>-cli`), one file for all. Refresh tokens rotate and a replay revokes the grant, so
a refresh re-reads under a cross-process lock and uses a token another process already got.

## K-6 — whoami asks the product

The account's tokens are opaque and only a product can verify them (with its client secret), so the
CLI cannot learn the person or role from the account. `whoami` reports what the kit knows (org, where
it came from, the credential and its expiry) and takes `identify`, the product's own call, for the
person and role.

## K-7 — Products' own credentials ride along during the move

`credentialFor` takes `legacy` credentials (SiteSpring's `ss_` profiles) into the same resolution,
the account's sign-in winning per org, so a product can switch `auth login` to the account without
breaking machines that hold its old keys. `<PRODUCT>_API_KEY` wins over both, as before.

## K-8 — A profile is only used with the issuer that made it

`FORSPRING_ACCOUNT_URL` points the kit at another account; profiles from the real one are then
ignored rather than sent there.
