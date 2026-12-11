/** Origin of the API (no /api/v1, no trailing slash). Read from EXPO_PUBLIC_API_URL. */
export const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');

/** Release builds must talk to the public service over HTTPS. */
export const requireHttps = !__DEV__;
