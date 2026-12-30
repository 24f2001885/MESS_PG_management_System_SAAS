import { configure_http_auth, http_request, reset_http_refresh_state } from '../src/api/http';
import { set_secure_storage_adapter, use_session_store } from '../src/store/session';

describe('mobile auth & single-flight token refresh', () => {
  beforeEach(() => {
    reset_http_refresh_state();

    const store = new Map<string, string>();

    set_secure_storage_adapter({
      get_item_async: async (key: string) => store.get(key) ?? null,

      set_item_async: async (key: string, value: string) => {
        store.set(key, value);
      },

      delete_item_async: async (key: string) => {
        store.delete(key);
      },
    });
  });

  it('triggers exactly one token refresh when two parallel requests get 401', async () => {
    let access_token = 'expired-access';
    const refresh_calls: string[] = [];

    const fetch_mock = jest.fn(async (url: string) => {
      if (url.endsWith('/auth/token-refreshes')) {
        refresh_calls.push(url);

        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              access_token: 'fresh-access',
              refresh_token: 'fresh-refresh',
            },
          }),
        } as Response;
      }

      if (access_token === 'expired-access') {
        return {
          ok: false,
          status: 401,
          json: async () => ({
            error: {
              code: 'UNAUTHORIZED',
              message: 'Expired',
            },
          }),
        } as Response;
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: { ok: true },
        }),
      } as Response;
    });

    global.fetch = fetch_mock as unknown as typeof fetch;

    configure_http_auth({
      get_access_token: () => access_token,
      get_refresh_token: () => 'old-refresh',

      set_tokens: async (tokens) => {
        access_token = tokens.access_token;
      },

      on_auth_failure: async () => undefined,
    });

    const [r1, r2] = await Promise.all([
      http_request<{ ok: boolean }>('/users/me'),
      http_request<{ ok: boolean }>('/businesses'),
    ]);

    expect(r1).toEqual({ ok: true });
    expect(r2).toEqual({ ok: true });
    expect(refresh_calls).toHaveLength(1);
  });

  it('stores session on sign_in and clears it on sign_out', async () => {
    await use_session_store.getState().sign_in({
      access_token: 'a1',
      refresh_token: 'r1',

      user: {
        id: 'u1',
        phone: '+919876543210',
        full_name: 'Asha',
        language: 'en',
      },

      memberships: [
        {
          id: 'm1',
          business_id: 'b1',
          property_id: 'p1',
          role: 'owner',
          status: 'active',
          permissions: [],
        },
      ],
    });

    expect(use_session_store.getState().user?.full_name).toBe('Asha');
    expect(use_session_store.getState().active_membership_id).toBe('m1');

    await use_session_store.getState().sign_out();

    expect(use_session_store.getState().user).toBeNull();
    expect(use_session_store.getState().access_token).toBeNull();
  });
});
