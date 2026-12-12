// A fake Forspring account: the agent endpoints a CLI touches, behaving as the account's own code
// does (forspringai/account src/agents/device.ts, oauth.ts, grants.ts): the device flow with one
// grant per ticked org, refresh rotation with replay detection, revocation.
export type FakeAccount = {
  fetch: typeof fetch;
  /** The person approves the pending code, ticking these orgs. */
  approve(orgs: string[]): void;
  deny(): void;
  /** Every request, for assertions: path and form fields. */
  calls: { path: string; body: Record<string, string> }[];
  /** Refresh tokens presented, and whether each grant is revoked. */
  revokedGrants: Set<string>;
  grantOf(token: string): string | undefined;
  down: boolean;
  now: () => number;
  setNow(ms: number): void;
};

const NAMES: Record<string, string> = { harbor: "Harbor", vertex: "Vertex", forspring: "Forspring" };

export function fakeAccount(o: { base?: string; start?: number } = {}): FakeAccount {
  const base = o.base ?? "https://account.forspring.ai";
  let clock = o.start ?? 1_800_000_000_000;
  let seq = 0;
  const tok = (p: string) => `${p}_${String(++seq).padStart(43, "x")}`;
  const device: { code?: string; status: "pending" | "approved" | "denied"; orgs: string[]; client?: string; product?: string } = { status: "pending", orgs: [] };
  const tokens = new Map<string, { grant: string; type: "access" | "refresh"; spent?: number; exp: number }>();
  const grants = new Map<string, { org: string; client: string; product: string; revoked: boolean; exp: number }>();
  const revokedGrants = new Set<string>();
  const calls: FakeAccount["calls"] = [];

  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const err = (error: string, d = error) => json(400, { error, error_description: d });

  function issue(grant: string) {
    const g = grants.get(grant)!;
    const access = tok("fat");
    const refresh = tok("frt");
    tokens.set(access, { grant, type: "access", exp: clock + 3600_000 });
    tokens.set(refresh, { grant, type: "refresh", exp: g.exp });
    return { org: g.org, org_name: NAMES[g.org] ?? g.org, resource: `https://api.${g.product}.app/o/${g.org}`, access_token: access, refresh_token: refresh, token_type: "Bearer", expires_in: 3600 };
  }

  const account: FakeAccount = {
    calls,
    revokedGrants,
    down: false,
    now: () => clock,
    setNow: (ms) => {
      clock = ms;
    },
    approve(orgs) {
      device.status = "approved";
      device.orgs = orgs;
    },
    deny() {
      device.status = "denied";
    },
    grantOf: (t) => tokens.get(t)?.grant,
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      const body = Object.fromEntries(new URLSearchParams(String(init?.body ?? "")));
      calls.push({ path: url.pathname, body });
      if (account.down) throw new TypeError("fetch failed");
      if (url.origin !== base) return json(404, {});
      if (url.pathname === "/oauth/device_authorization") {
        const m = /^([a-z]+)-cli$/.exec(body.client_id ?? "");
        if (!m) return json(401, { error: "invalid_client", error_description: "Unknown client_id." });
        device.code = `dev_${++seq}`;
        device.status = "pending";
        device.client = body.client_id;
        device.product = m[1];
        return json(200, { device_code: device.code, user_code: "BCDF-GHJK", verification_uri: `${base}/device`, verification_uri_complete: `${base}/device?user_code=BCDF-GHJK`, expires_in: 600, interval: 5 });
      }
      if (url.pathname === "/oauth/token") {
        if (body.grant_type === "urn:ietf:params:oauth:grant-type:device_code") {
          if (body.device_code !== device.code || body.client_id !== device.client) return err("invalid_grant");
          if (device.status === "pending") return err("authorization_pending");
          if (device.status === "denied") return err("access_denied", "The person declined.");
          device.code = undefined;
          const each = device.orgs.map((org) => {
            const id = `agt_${++seq}`;
            grants.set(id, { org, client: device.client!, product: device.product!, revoked: false, exp: clock + 30 * 86400_000 });
            return issue(id);
          });
          const first = each[0]!;
          return json(200, { ...first, scope: "", org_tokens: each });
        }
        if (body.grant_type === "refresh_token") {
          const t = tokens.get(body.refresh_token ?? "");
          if (!t || t.type !== "refresh") return err("invalid_grant", "Unknown refresh token.");
          const g = grants.get(t.grant)!;
          if (g.client !== body.client_id) return err("invalid_grant", "Not this client's.");
          if (g.revoked || g.exp <= clock) return err("invalid_grant", "The grant has ended: sign in again.");
          if (t.spent !== undefined) {
            if (clock - t.spent > 30_000) {
              g.revoked = true;
              revokedGrants.add(t.grant);
              return err("invalid_grant", "Replayed: the grant is revoked.");
            }
            return err("invalid_grant", "This refresh token was just used.");
          }
          t.spent = clock;
          const out = issue(t.grant);
          return json(200, { access_token: out.access_token, token_type: "Bearer", expires_in: 3600, refresh_token: out.refresh_token, scope: "", org: out.org, org_name: out.org_name, resource: out.resource });
        }
        return err("unsupported_grant_type");
      }
      if (url.pathname === "/oauth/revoke") {
        const t = tokens.get(body.token ?? "");
        if (t) {
          const g = grants.get(t.grant)!;
          if (!body.client_id || g.client === body.client_id) {
            g.revoked = true;
            revokedGrants.add(t.grant);
          }
        }
        return json(200, {});
      }
      return json(404, {});
    }) as typeof fetch,
  };
  return account;
}
