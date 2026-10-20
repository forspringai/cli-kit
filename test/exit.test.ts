import { REFUSALS as UI_REFUSALS } from "@forspring/ui/refusals";
import { describe, expect, it } from "vitest";
import { EXIT, exitFor, exitForReason, exitForStatus, REFUSALS, refusal } from "../src/exit.js";

describe("exit codes", () => {
  it("holds the same refusal statuses and exit codes as @forspring/ui", () => {
    const ui = Object.fromEntries(Object.entries(UI_REFUSALS).map(([k, v]) => [k, { status: v.status, exit: v.exit }]));
    expect(REFUSALS).toEqual(ui);
  });

  it("maps HTTP statuses as the suite does (SiteSpring D36)", () => {
    expect([200, 400, 422, 401, 403, 404, 409, 429, 500, 503].map(exitForStatus)).toEqual([0, 2, 2, 4, 4, 3, 6, 7, 1, 1]);
  });

  it("maps reasons, the device flow's included, and an unknown reason to 1", () => {
    expect(exitForReason("org_required")).toBe(EXIT.invalid);
    expect(exitForReason("not_a_member")).toBe(EXIT.notFound);
    expect(exitForReason("access_denied")).toBe(EXIT.forbidden);
    expect(exitForReason("expired_token")).toBe(EXIT.invalidState);
    expect(exitForReason("something_new")).toBe(EXIT.failure);
  });

  it("exits 0 for anything but ok: false", () => {
    expect(exitFor({ ok: true })).toBe(0);
    expect(exitFor({ value: 1 })).toBe(0);
    expect(exitFor(refusal("not_signed_in", "No."))).toBe(4);
    expect(exitFor({ ok: false, reason: "x", exit: 6 })).toBe(6);
  });
});
