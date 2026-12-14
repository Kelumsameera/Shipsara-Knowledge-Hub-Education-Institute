import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from './api';

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowAlert: true, shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true }) });

export async function registerPushDevice() {
  if (!Device.isDevice) return false;
  const current = await Notifications.getPermissionsAsync();
  let status = current.status;
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return false;
  const token = (await Notifications.getExpoPushTokenAsync()).data;
  await api('/notifications/devices', { method: 'POST', body: JSON.stringify({ pushToken: token, platform: Platform.OS, name: Device.deviceName ?? undefined }) });
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default', { name: 'default', importance: Notifications.AndroidImportance.DEFAULT });
  return true;
}

/** Signing out: a child's messages must not keep arriving on this phone. */
export async function unregisterPushDevice() {
  if (!Device.isDevice || (await Notifications.getPermissionsAsync()).status !== 'granted') return;
  const token = (await Notifications.getExpoPushTokenAsync()).data;
  await api('/notifications/device/unregister', { method: 'POST', body: JSON.stringify({ pushToken: token }) });
}
