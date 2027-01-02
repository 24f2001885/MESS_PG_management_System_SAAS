jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'tk-1' }),
}));

import {
  clear_delivery_queue,
  enqueue_delivery_tick,
  flush_delivery_queue,
  get_queued_delivery_ticks,
} from '../src/offline/delivery-queue';
import { get_allowed_ticket_actions } from '../app/tickets/[id]';
import { resolve_push_route } from '../src/features/push';
import { configure_http_auth, reset_http_refresh_state } from '../src/api/http';

describe('P2 offline delivery queue, push routing & ticket actions', () => {
  beforeEach(() => {
    clear_delivery_queue();
    reset_http_refresh_state();
    configure_http_auth({
      get_access_token: () => 'token',
      get_refresh_token: () => 'refresh',
      set_tokens: async () => undefined,
      on_auth_failure: async () => undefined,
    });
  });

  it('flushes queued delivery ticks once on reconnect', async () => {
    const fetch_mock = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: { id: 'd-1', delivered: true } }),
    }));
    global.fetch = fetch_mock as unknown as typeof fetch;

    enqueue_delivery_tick('biz-1', 'd-1', true);
    expect(get_queued_delivery_ticks()).toHaveLength(1);

    const first = await flush_delivery_queue();
    expect(first).toEqual({ synced: 1, failed: 0 });
    expect(get_queued_delivery_ticks()).toHaveLength(0);

    const second = await flush_delivery_queue();
    expect(second).toEqual({ synced: 0, failed: 0 });
    expect(fetch_mock).toHaveBeenCalledTimes(1);
  });

  it('enforces role-based ticket actions and push deep links', () => {
    expect(
      get_allowed_ticket_actions({
        status: 'resolved',
        is_creator: true,
        is_owner_or_staff: false,
      }),
    ).toEqual(['open']);

    expect(
      get_allowed_ticket_actions({
        status: 'open',
        is_creator: false,
        is_owner_or_staff: true,
      }),
    ).toEqual(['acknowledged']);

    expect(resolve_push_route({ screen: 'ticket', id: 'tk-99' })).toBe('/tickets/tk-99');
    expect(resolve_push_route({ screen: 'menu' })).toBe('/(member)/meals');
    expect(resolve_push_route({ screen: 'notice' })).toBe('/(member)/notices');
  });
});
