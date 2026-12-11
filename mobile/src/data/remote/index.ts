import { apiUrl, requireHttps } from '@/config/env';

import { createApi } from './endpoints.ts';

export { createApiClient, type ApiClient, type TokenProvider } from './client.ts';
export { createApi, type Api } from './endpoints.ts';
export { ApiError, isApiError, type ApiErrorKind } from './errors.ts';
export { describeApiError } from './messages.ts';

let tokenProvider: (() => string | null | undefined | Promise<string | null | undefined>) | undefined;

/** Lets the session layer (login / SecureStore tasks) supply the Bearer token. */
export function setTokenProvider(provider: typeof tokenProvider) {
  tokenProvider = provider;
}

/** App-wide API instance configured from EXPO_PUBLIC_API_URL. */
export const api = createApi({ baseUrl: apiUrl, requireHttps, getToken: () => tokenProvider?.() });
