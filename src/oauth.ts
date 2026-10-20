// The account's agent endpoints a CLI uses (account docs/agent-authority.md, D-39): the device flow
// (RFC 8628), refresh with rotation, and revocation (RFC 7009). Public client, no secret.

export const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";
const TIMEOUT_MS = 15_000;

export type DeviceStart = {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
};

/** One org's tokens, as the token endpoint answers them (D-100: one grant per org). */
export type OrgToken = {
  org: string;
  org_name: string;
  resource: string;
  access_token: string;
  refresh_token: string;
  expires_in: number;
};

export type OAuthError = { error: string; error_description?: string; status: number };
export type Answer<T> = { ok: true; value: T } | { ok: false; error: OAuthError };

async function post(f: typeof fetch, url: string, body: Record<string, string>): Promise<{ status: number; json: Record<string, unknown> } | null> {
  try {
    const res = await f(url, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams(body).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => ({}))) as unknown;
    return { status: res.status, json: json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : {} };
  } catch {
    return null;
  }
}

const unreachable = (): { ok: false; error: OAuthError } => ({ ok: false, error: { error: "account_unavailable", error_description: "The Forspring account did not answer.", status: 0 } });

function failed(r: { status: number; json: Record<string, unknown> }): { ok: false; error: OAuthError } {
  const error = typeof r.json.error === "string" ? r.json.error : r.status >= 500 ? "account_unavailable" : "invalid_response";
  const description = typeof r.json.error_description === "string" ? r.json.error_description : undefined;
  return { ok: false, error: { error, status: r.status, ...(description === undefined ? {} : { error_description: description }) } };
}

export async function startDevice(f: typeof fetch, account: string, clientId: string, deviceName?: string, resource?: string): Promise<Answer<DeviceStart>> {
  const body: Record<string, string> = { client_id: clientId };
  if (deviceName) body.device_name = deviceName.slice(0, 60);
  if (resource) body.resource = resource;
  const r = await post(f, `${account}/oauth/device_authorization`, body);
  if (r === null) return unreachable();
  if (r.status !== 200 || typeof r.json.device_code !== "string" || typeof r.json.user_code !== "string") return failed(r);
  const j = r.json;
  const uri = typeof j.verification_uri === "string" ? j.verification_uri : `${account}/device`;
  return {
    ok: true,
    value: {
      device_code: j.device_code as string,
      user_code: j.user_code as string,
      verification_uri: uri,
      verification_uri_complete: typeof j.verification_uri_complete === "string" ? j.verification_uri_complete : `${uri}?user_code=${encodeURIComponent(j.user_code as string)}`,
      expires_in: typeof j.expires_in === "number" ? j.expires_in : 600,
      interval: typeof j.interval === "number" ? j.interval : 5,
    },
  };
}

function orgTokens(j: Record<string, unknown>): OrgToken[] | null {
  const one = (x: unknown): OrgToken | null => {
    const t = x as Record<string, unknown>;
    if (!t || typeof t.access_token !== "string" || typeof t.refresh_token !== "string" || typeof t.org !== "string") return null;
    return {
      org: t.org,
      org_name: typeof t.org_name === "string" ? t.org_name : t.org,
      resource: typeof t.resource === "string" ? t.resource : "",
      access_token: t.access_token,
      refresh_token: t.refresh_token,
      expires_in: typeof t.expires_in === "number" ? t.expires_in : 3600,
    };
  };
  if (Array.isArray(j.org_tokens) && j.org_tokens.length > 0) {
    const all = j.org_tokens.map(one);
    return all.every((t) => t !== null) ? (all as OrgToken[]) : null;
  }
  const top = one(j);
  return top === null ? null : [top];
}

/** One poll of the token endpoint. `authorization_pending` and `slow_down` come back as errors. */
export async function pollDevice(f: typeof fetch, account: string, clientId: string, deviceCode: string): Promise<Answer<OrgToken[]>> {
  const r = await post(f, `${account}/oauth/token`, { grant_type: DEVICE_GRANT, device_code: deviceCode, client_id: clientId });
  if (r === null) return unreachable();
  if (r.status !== 200) return failed(r);
  const tokens = orgTokens(r.json);
  return tokens === null ? { ok: false, error: { error: "invalid_response", error_description: "The account's answer had no tokens.", status: 200 } } : { ok: true, value: tokens };
}

export async function refresh(f: typeof fetch, account: string, clientId: string, refreshToken: string): Promise<Answer<OrgToken>> {
  const r = await post(f, `${account}/oauth/token`, { grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId });
  if (r === null) return unreachable();
  if (r.status !== 200) return failed(r);
  const tokens = orgTokens(r.json);
  return tokens?.[0] ? { ok: true, value: tokens[0] } : { ok: false, error: { error: "invalid_response", error_description: "The account's answer had no tokens.", status: 200 } };
}

/** RFC 7009: answers 200 for an unknown token too, so only reaching the account counts. */
export async function revoke(f: typeof fetch, account: string, clientId: string, token: string): Promise<boolean> {
  const r = await post(f, `${account}/oauth/revoke`, { token, client_id: clientId });
  return r !== null && r.status === 200;
}
