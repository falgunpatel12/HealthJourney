import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'healthjourney_access_token';
let memoryFallback: string | null = null;

/**
 * Persist JWT securely on iOS/Android via expo-secure-store.
 * Falls back to in-memory storage on web where native SecureStore is unavailable.
 */
export async function getStoredToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return memoryFallback;
  }
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return memoryFallback;
  }
}

export async function setStoredToken(token: string): Promise<void> {
  memoryFallback = token;
  if (Platform.OS === 'web') {
    return;
  }
  try {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
  } catch {
    // Keep memory fallback if native keystore is unavailable.
  }
}

export async function clearStoredToken(): Promise<void> {
  memoryFallback = null;
  if (Platform.OS === 'web') {
    return;
  }
  try {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    // Ignore cleanup errors.
  }
}
