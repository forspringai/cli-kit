import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { namedOrg, takeOrgFlag } from "../src/org.js";
import { accountUrl, envNames } from "../src/product.js";

describe("takeOrgFlag", () => {
  it("takes --org <org> and --org=<org> from anywhere after the script", () => {
    expect(takeOrgFlag(["node", "cli", "deploy", "--org", "harbor", "--yes"])).toEqual({ argv: ["node", "cli", "deploy", "--yes"], org: "harbor" });
    expect(takeOrgFlag(["node", "cli", "--org=vertex", "status"])).toEqual({ argv: ["node", "cli", "status"], org: "vertex" });
  });
  it("leaves what follows -- and commands with their own --org alone", () => {
    expect(takeOrgFlag(["node", "cli", "exec", "--", "x", "--org", "a"])).toEqual({ argv: ["node", "cli", "exec", "--", "x", "--org", "a"], org: undefined });
    expect(takeOrgFlag(["node", "cli", "auth", "logout", "--org", "a"], ["auth"]).org).toBeUndefined();
  });
});

describe("namedOrg", () => {
  const root = mkdtempSync(join(tmpdir(), "cli-kit-org-"));
  const deep = join(root, "a", "b");
  mkdirSync(deep, { recursive: true });
  writeFileSync(join(root, ".forspring.json"), JSON.stringify({ org: "harbor" }));
  writeFileSync(join(root, "a", ".forspring.json"), "{}");

  it("walks up to the nearest .forspring.json that names an org", () => {
    expect(namedOrg({ product: "dataspring", env: {}, cwd: deep })).toEqual({ org: "harbor", from: ".forspring.json", file: join(root, ".forspring.json") });
  });
  it("puts the flag before the product's variable before FORSPRING_ORG before the file", () => {
    const env = { DATASPRING_ORG: "b", FORSPRING_ORG: "c" };
    expect(namedOrg({ product: "dataspring", flag: "a", env, cwd: deep })?.org).toBe("a");
    expect(namedOrg({ product: "dataspring", env, cwd: deep })).toEqual({ org: "b", from: "DATASPRING_ORG" });
    expect(namedOrg({ product: "dataspring", env: { FORSPRING_ORG: "c" }, cwd: deep })).toEqual({ org: "c", from: "FORSPRING_ORG" });
  });
  it("is null when nothing names one", () => {
    expect(namedOrg({ product: "dataspring", env: {}, cwd: tmpdir() })).toBeNull();
  });
});

describe("names", () => {
  it("derives the suite's variables from the product", () => {
    expect(envNames("pulsespring")).toEqual({ apiKey: "PULSESPRING_API_KEY", org: "PULSESPRING_ORG", apiUrl: "PULSESPRING_API_URL" });
  });
  it("defaults the account and refuses plain http but for localhost", () => {
    expect(accountUrl({})).toBe("https://account.forspring.ai");
    expect(accountUrl({ FORSPRING_ACCOUNT_URL: "http://localhost:8787/" })).toBe("http://localhost:8787");
    expect(() => accountUrl({ FORSPRING_ACCOUNT_URL: "http://evil.test" })).toThrow(/https/);
  });
});
