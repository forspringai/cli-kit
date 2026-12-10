import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The package exports dist/, which is checked in: a source change without a rebuilt dist ships the OLD code
// (cli-kit v0.1.1 did exactly that, 10 Dec 2026). This builds src into a temp dir and compares it with dist/.
function files(dir: string, base = dir): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) Object.assign(out, files(p, base));
    else out[p.slice(base.length + 1)] = readFileSync(p, "utf8");
  }
  return out;
}

describe("dist/ is in step with src/", () => {
  it("a fresh build equals the committed dist (run `pnpm build` and commit dist)", () => {
    const tmp = mkdtempSync(join(tmpdir(), "kit-dist-"));
    try {
      execFileSync("pnpm", ["exec", "tsc", "-p", "tsconfig.build.json", "--outDir", tmp], { cwd: process.cwd(), stdio: "pipe" });
      expect(files(tmp)).toEqual(files(join(process.cwd(), "dist")));
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 60_000);
});
