// @forspring/cli-kit: what every Forspring product CLI does the same way (hub D-99, D-104).
export { login, logout, credentialFor, whoami, REFRESH_MARGIN_MS, GRANT_TTL_MS } from "./auth.js";
export type {
  Credential,
  CredentialOptions,
  Identity,
  LegacyCredential,
  LoginOptions,
  LoginResult,
  LogoutOptions,
  LogoutResult,
  OrgFrom,
  OrgListing,
  SignedInOrg,
  WhoamiOptions,
  WhoamiResult,
} from "./auth.js";
export { EXIT, REFUSALS, exitFor, exitForReason, exitForStatus, isRefusalReason, refusal } from "./exit.js";
export type { ExitCode, Refusal, RefusalReason } from "./exit.js";
export { findProjectOrg, howToNameOrg, namedOrg, readProjectOrg, takeOrgFlag } from "./org.js";
export type { NamedOrg, OrgSource } from "./org.js";
export { DEFAULT_ACCOUNT_URL, accountUrl, cliClientId, envNames, envPrefix } from "./product.js";
export type { Env, ProductOptions } from "./product.js";
export { CredentialStore, configDir, profileKey, FILE_VERSION } from "./store.js";
export type { Profile, ProfileMeta, Storage, Tokens } from "./store.js";
export { KEYCHAIN_SERVICE, detectKeychain, macosKeychain, secretService } from "./keychain.js";
export type { Runner, SecretBackend } from "./keychain.js";
export { canOpenBrowser, openBrowser } from "./browser.js";
export { emit, toText, wantsJson } from "./output.js";
