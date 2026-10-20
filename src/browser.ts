import { spawn } from "node:child_process";
import type { Env } from "./product.js";

/** Never over SSH, and on Linux never without a display: there is no browser to open there. */
export function canOpenBrowser(env: Env = process.env, platform: NodeJS.Platform = process.platform): boolean {
  if (env.SSH_CONNECTION || env.SSH_TTY || env.SSH_CLIENT) return false;
  if (env.CI) return false;
  if (platform === "linux" || platform === "freebsd" || platform === "openbsd") return Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
  return platform === "darwin" || platform === "win32";
}

/** Opens `url` in the default browser; false when it could not even try. */
export function openBrowser(url: string, platform: NodeJS.Platform = process.platform): boolean {
  if (!/^https?:\/\//.test(url)) return false;
  const [command, args] =
    platform === "darwin" ? ["open", [url]] : platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : ["xdg-open", [url]];
  try {
    const child = spawn(command as string, args as string[], { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}
