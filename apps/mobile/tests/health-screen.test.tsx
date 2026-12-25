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

  it('shows loading state while checking API health', () => {
    MOCK_GET_HEALTH.mockImplementation(() => new Promise(() => undefined));
    const { getByTestId, getByText } = render_with_query_client(<HealthScreen />);

    expect(getByText('MessMate')).toBeTruthy();
    expect(getByTestId('health-loading')).toBeTruthy();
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

    const { getByTestId, getByText } = render_with_query_client(<HealthScreen />);

    await waitFor(() => {
      expect(getByTestId('health-ok')).toBeTruthy();
    });
    expect(getByText(/All services are healthy/i)).toBeTruthy();
  });

  it('shows error state and retries when Retry button is pressed', async () => {
    MOCK_GET_HEALTH.mockResolvedValueOnce({
      ok: false,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Database unreachable',
      request_id: 'req-123',
    });

    const { getByTestId, getByLabelText } = render_with_query_client(<HealthScreen />);

    await waitFor(() => {
      expect(getByTestId('health-error')).toBeTruthy();
    });

    MOCK_GET_HEALTH.mockResolvedValueOnce({
      ok: true,
      data: {
        status: 'ok',
        database: 'ok',
        cache: 'ok',
      },
    });

    const retry_button = getByLabelText('Retry checking API health status');
    fireEvent.press(retry_button);

    await waitFor(() => {
      expect(getByTestId('health-ok')).toBeTruthy();
    });
    expect(MOCK_GET_HEALTH).toHaveBeenCalledTimes(2);
  });

  it('maintains exact key parity between English and Hindi locales', () => {
    const en_keys = collect_keys(en_locale as unknown as Record<string, unknown>);
    const hi_keys = collect_keys(hi_locale as unknown as Record<string, unknown>);

    expect(hi_keys).toEqual(en_keys);
  });
});
