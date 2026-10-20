# @forspring/cli-kit

The Forspring suite's shared CLI library (hub D-99, D-104, tick qb4): device-flow sign-in at the
account, the shared credential store, org resolution, whoami, exit codes and refusals. The contract
is README.md; decisions are docs/decisions.md (K-n).

```
pnpm install
pnpm check        # typecheck, tests, build, dist/ in step with src/
pnpm test:live    # asks the real account for a device code (approves nothing)
```

- No runtime dependencies (K-2). Node 20+ and Bun, ESM.
- `dist/` is checked in: run `pnpm build` and commit it with every source change.
- Release: bump `package.json`, `pnpm check`, commit, tag `vX.Y.Z`, push the tag. Products pin the tag.
- Never print or log a token. Tests use the fake account in test/fake-account.ts.
- Commit direct to main.
