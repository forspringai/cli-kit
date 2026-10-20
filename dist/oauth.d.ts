export declare const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";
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
export type OAuthError = {
    error: string;
    error_description?: string;
    status: number;
};
export type Answer<T> = {
    ok: true;
    value: T;
} | {
    ok: false;
    error: OAuthError;
};
export declare function startDevice(f: typeof fetch, account: string, clientId: string, deviceName?: string, resource?: string): Promise<Answer<DeviceStart>>;
/** One poll of the token endpoint. `authorization_pending` and `slow_down` come back as errors. */
export declare function pollDevice(f: typeof fetch, account: string, clientId: string, deviceCode: string): Promise<Answer<OrgToken[]>>;
export declare function refresh(f: typeof fetch, account: string, clientId: string, refreshToken: string): Promise<Answer<OrgToken>>;
/** RFC 7009: answers 200 for an unknown token too, so only reaching the account counts. */
export declare function revoke(f: typeof fetch, account: string, clientId: string, token: string): Promise<boolean>;
