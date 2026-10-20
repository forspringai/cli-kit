import { describe, expect, it } from "vitest";
import { refusal } from "../src/exit.js";
import { emit, toText } from "../src/output.js";

describe("output", () => {
  it("prints a refusal as reason, note, the orgs and the fix, to stderr, and exits by its reason", () => {
    let out = "";
    let err = "";
    const code = emit(refusal("org_required", "Signed in to 2 orgs.", "Name one with --org.", { orgs: [{ org: "noon", org_name: "Noon" }, { org: "spekta", org_name: "spekta" }] }), {
      json: false,
      stdout: (s) => (out += s),
      stderr: (s) => (err += s),
    });
    expect(code).toBe(2);
    expect(out).toBe("");
    expect(err).toBe("org_required: Signed in to 2 orgs.\nYour orgs: noon (Noon), spekta\nFix: Name one with --org.\n");
  });
  it("prints JSON as is with --json", () => {
    let out = "";
    expect(emit({ ok: true, org: "noon" }, { json: true, stdout: (s) => (out += s) })).toBe(0);
    expect(JSON.parse(out)).toEqual({ ok: true, org: "noon" });
  });
  it("prints a result's fields one per line", () => {
    expect(toText({ ok: true, org: "noon", role: null, credential: { kind: "account" } })).toBe('org: noon\ncredential: {"kind":"account"}\n');
  });
});
