import { Platform } from 'react-native';
import { register_device_token } from '../api/support';

export interface PushNotificationData {
  screen?: 'ticket' | 'menu' | 'notice';
  id?: string;
}

export function resolve_push_route(data: PushNotificationData): string | null {
  if (!data?.screen) {
    return null;
  }
  if (data.screen === 'ticket' && data.id) {
    return `/tickets/${encodeURIComponent(data.id)}`;
  }
  if (data.screen === 'menu') {
    return '/(member)/meals';
  }
  if (data.screen === 'notice') {
    return '/(member)/notices';
  }
  return null;
}

export async function register_for_push_notifications(): Promise<{
  granted: boolean;
  registered: boolean;
}> {
  try {
    // Load expo-notifications dynamically so offline unit tests run cleanly.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Notifications = require('expo-notifications') as {
      // eslint-disable-next-line @typescript-eslint/naming-convention
      getPermissionsAsync: () => Promise<{ status: string }>;
      // eslint-disable-next-line @typescript-eslint/naming-convention
      requestPermissionsAsync: () => Promise<{ status: string }>;
      // eslint-disable-next-line @typescript-eslint/naming-convention
      getExpoPushTokenAsync: () => Promise<{ data: string }>;
    };

    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      status = requested.status;
    }
    if (status !== 'granted') {
      return { granted: false, registered: false };
    }

    const token_res = await Notifications.getExpoPushTokenAsync();
    const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';
    await register_device_token({
      token: token_res.data,
      platform,
    });
    return { granted: true, registered: true };
  } catch {
    // Graceful degradation when notifications are denied or unavailable.
    return { granted: false, registered: false };
  }
}
