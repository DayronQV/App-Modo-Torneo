/** Base URL of the API, without trailing slashes. Read from EXPO_PUBLIC_API_URL. */
export const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
