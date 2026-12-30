import type { ConfigContext, ExpoConfig } from 'expo/config';

const APP_SCHEME = 'messmate';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'MessMate',
  slug: 'messmate',
  version: '0.1.0',
  scheme: APP_SCHEME,
  platforms: ['ios', 'android'],
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  newArchEnabled: true,
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.messmate.app',
  },
  android: {
    package: 'com.messmate.app',
    // Minimal permissions only for P0
    permissions: ['android.permission.INTERNET'],
  },
  plugins: [
    'expo-router',
    'expo-localization',
    [
      'expo-build-properties',
      {
        android: {
          // Android 8.0+ (API level 26)
          minSdkVersion: 26,
        },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
});
