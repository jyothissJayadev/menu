import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { ENV } from '../config/env';

const key = 'lavino.staff.session';

function parseRecord(raw) {
  if (!raw) return null;
  try {
    const record = JSON.parse(raw);
    return record?.api === ENV.API_URL && record.refreshToken ? record.refreshToken : null;
  } catch {
    return null;
  }
}

export async function readRefreshToken() {
  if (Platform.OS === 'web') {
    const token = parseRecord(globalThis.localStorage?.getItem(key));
    if (token) return token;
    // Migrate any existing tab-scoped session saved before persistent storage.
    const legacyRaw = globalThis.sessionStorage?.getItem(key);
    const legacyToken = parseRecord(legacyRaw);
    if (legacyToken) {
      globalThis.localStorage?.setItem(key, legacyRaw);
      globalThis.sessionStorage?.removeItem(key);
      return legacyToken;
    }
    return null;
  }
  return parseRecord(await SecureStore.getItemAsync(key));
}

export async function saveRefreshToken(refreshToken) {
  const value = JSON.stringify({ api: ENV.API_URL, refreshToken });
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(key, value);
    globalThis.sessionStorage?.removeItem(key);
  } else {
    await SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  }
}

export async function clearRefreshToken() {
  if (Platform.OS === 'web') {
    globalThis.localStorage?.removeItem(key);
    globalThis.sessionStorage?.removeItem(key);
  } else {
    await SecureStore.deleteItemAsync(key);
  }
}
