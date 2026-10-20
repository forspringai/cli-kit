import type { Env } from "./product.js";
/** Never over SSH, and on Linux never without a display: there is no browser to open there. */
export declare function canOpenBrowser(env?: Env, platform?: NodeJS.Platform): boolean;
/** Opens `url` in the default browser; false when it could not even try. */
export declare function openBrowser(url: string, platform?: NodeJS.Platform): boolean;
