import * as SecureStore from 'expo-secure-store';

import { createSecureSessionStorage } from './secureSessionStorage.ts';

/** Session storage backed by the device keystore (Android Keystore / iOS Keychain). */
export const secureSessionStorage = createSecureSessionStorage({
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  deleteItem: (key) => SecureStore.deleteItemAsync(key),
});
