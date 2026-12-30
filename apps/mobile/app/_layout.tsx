import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { get_color_palette } from '@messmate/shared/design-tokens/tokens';
import { bind_query_client, use_session_store } from '@/store/session';
import '@/i18n';

export default function RootLayout() {
  const color_scheme = useColorScheme();
  const palette = get_color_palette(color_scheme === 'dark' ? 'dark' : 'light');

  const query_client = useMemo(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            staleTime: 30_000,
          },
        },
      }),
    [],
  );

  useEffect(() => {
    bind_query_client(query_client);
    void use_session_store.getState().restore();
  }, [query_client]);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={query_client}>
        <StatusBar style={color_scheme === 'dark' ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: palette.surface },
            headerTintColor: palette.primary,
            contentStyle: { backgroundColor: palette.background },
            headerTitle: 'MessMate',
          }}
        />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
