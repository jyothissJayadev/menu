import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { ENV } from '../config/env';

const key = 'lavino.staff.session';

export async function readRefreshToken() {
  const value = Platform.OS === 'web'
    ? globalThis.sessionStorage.getItem(key)
    : await SecureStore.getItemAsync(key);
  if (!value) return null;
  const record = JSON.parse(value);
  return record.api === ENV.API_URL ? record.refreshToken : null;
}

export async function saveRefreshToken(refreshToken) {
  const value = JSON.stringify({ api: ENV.API_URL, refreshToken });
  if (Platform.OS === 'web') globalThis.sessionStorage.setItem(key, value);
  else await SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}

export async function clearRefreshToken() {
  if (Platform.OS === 'web') globalThis.sessionStorage.removeItem(key);
  else await SecureStore.deleteItemAsync(key);
}
