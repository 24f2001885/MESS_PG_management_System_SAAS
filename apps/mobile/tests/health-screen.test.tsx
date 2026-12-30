import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import en_locale from '@messmate/shared/locales/en.json';
import hi_locale from '@messmate/shared/locales/hi.json';
import HealthScreen from '../app/index';
import * as api_client from '@/api/client';
import i18n from '@/i18n';

jest.mock('@/api/client', () => ({
  get_health: jest.fn(),
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
  }),
}));

const MOCK_GET_HEALTH = api_client.get_health as jest.MockedFunction<typeof api_client.get_health>;

function render_with_query_client(ui: React.ReactElement) {
  const query_client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  return render(<QueryClientProvider client={query_client}>{ui}</QueryClientProvider>);
}

function collect_keys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const full_key = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      keys.push(...collect_keys(value as Record<string, unknown>, full_key));
    } else {
      keys.push(full_key);
    }
  }
  return keys.sort();
}

describe('HealthScreen', () => {
  beforeEach(async () => {
    MOCK_GET_HEALTH.mockReset();
    await i18n.changeLanguage('en');
  });

  it('shows loading state while checking API health', async () => {
    MOCK_GET_HEALTH.mockImplementation(() => new Promise(() => undefined));
    const { getByTestId: get_by_test_id, getByText: get_by_text } = await render_with_query_client(
      <HealthScreen />,
    );

    expect(get_by_text('MessMate')).toBeTruthy();
    expect(get_by_test_id('health-loading')).toBeTruthy();
  });

  it('shows ok state when API returns healthy response', async () => {
    MOCK_GET_HEALTH.mockResolvedValue({
      ok: true,
      data: {
        status: 'ok',
        database: 'ok',
        cache: 'ok',
      },
    });

    const { getByTestId: get_by_test_id, getByText: get_by_text } = await render_with_query_client(
      <HealthScreen />,
    );

    await waitFor(() => {
      expect(get_by_test_id('health-ok')).toBeTruthy();
    });
    expect(get_by_text(/All services are healthy/i)).toBeTruthy();
  });

  it('shows error state and retries when Retry button is pressed', async () => {
    MOCK_GET_HEALTH.mockResolvedValueOnce({
      ok: false,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Database unreachable',
      request_id: 'req-123',
    });

    const { getByTestId: get_by_test_id, getByLabelText: get_by_label_text } =
      await render_with_query_client(<HealthScreen />);

    await waitFor(() => {
      expect(get_by_test_id('health-error')).toBeTruthy();
    });

    MOCK_GET_HEALTH.mockResolvedValueOnce({
      ok: true,
      data: {
        status: 'ok',
        database: 'ok',
        cache: 'ok',
      },
    });

    const retry_button = get_by_label_text('Retry checking API health status');
    fireEvent.press(retry_button);

    await waitFor(() => {
      expect(get_by_test_id('health-ok')).toBeTruthy();
    });
    expect(MOCK_GET_HEALTH).toHaveBeenCalledTimes(2);
  });

  it('maintains exact key parity between English and Hindi locales', () => {
    const en_keys = collect_keys(en_locale as unknown as Record<string, unknown>);
    const hi_keys = collect_keys(hi_locale as unknown as Record<string, unknown>);

    expect(hi_keys).toEqual(en_keys);
  });
});
