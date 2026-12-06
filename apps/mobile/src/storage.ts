import * as SecureStore from 'expo-secure-store';

const ACCESS = 'skh.mobile.access';
const REFRESH = 'skh.mobile.refresh';
export async function saveTokens(accessToken: string, refreshToken: string) {
  await Promise.all([SecureStore.setItemAsync(ACCESS, accessToken), SecureStore.setItemAsync(REFRESH, refreshToken)]);
}
export async function getTokens() { return { accessToken: await SecureStore.getItemAsync(ACCESS), refreshToken: await SecureStore.getItemAsync(REFRESH) }; }
export async function clearTokens() { await Promise.all([SecureStore.deleteItemAsync(ACCESS), SecureStore.deleteItemAsync(REFRESH)]); }
