// One live smoke test against the real account: it asks for a device code and nothing more. Nobody
// approves it, so it expires in ten minutes and no grant is made. `pnpm test:live`.
import { describe, expect, it } from "vitest";
import { startDevice } from "../src/oauth.js";

const live = process.env.CLI_KIT_LIVE === "1";

describe.skipIf(!live)("live: account.forspring.ai", () => {
  it("answers a device authorization for sitespring-cli with a code and the /device page", async () => {
    const r = await startDevice(fetch, "https://account.forspring.ai", "sitespring-cli", "cli-kit live smoke test");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.user_code).toMatch(/^[B-DF-HJ-NP-TV-XZ]{4}-[B-DF-HJ-NP-TV-XZ]{4}$/);
    expect(r.value.verification_uri).toBe("https://account.forspring.ai/device");
    expect(r.value.verification_uri_complete).toBe(`https://account.forspring.ai/device?user_code=${r.value.user_code}`);
    expect(r.value.interval).toBeGreaterThanOrEqual(5);
    expect(r.value.expires_in).toBeGreaterThan(0);
    expect(r.value.device_code.length).toBeGreaterThan(20);
  });

  it("refuses a client it does not know", async () => {
    const r = await startDevice(fetch, "https://account.forspring.ai", "nosuchproduct-cli");
    expect(r).toMatchObject({ ok: false, error: { error: "invalid_client", status: 401 } });
  });
});
