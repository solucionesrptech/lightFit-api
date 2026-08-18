export const REFRESH_COOKIE_NAME = 'lf_refresh';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

export type RefreshCookieOptions = {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax' | 'none' | 'strict';
  path: string;
  maxAge: number;
};

export function buildRefreshCookieOptions(
  secure: boolean,
  maxAgeSeconds: number,
  sameSite: 'lax' | 'none' | 'strict' = 'lax',
): RefreshCookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite,
    path: REFRESH_COOKIE_PATH,
    maxAge: maxAgeSeconds * 1000,
  };
}

/** Opciones para clearCookie: mismas path/secure/sameSite que al crear. */
export function buildClearRefreshCookieOptions(
  secure: boolean,
  sameSite: 'lax' | 'none' | 'strict' = 'lax',
): Pick<RefreshCookieOptions, 'httpOnly' | 'secure' | 'sameSite' | 'path'> {
  return {
    httpOnly: true,
    secure,
    sameSite,
    path: REFRESH_COOKIE_PATH,
  };
}
