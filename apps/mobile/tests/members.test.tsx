import {
  accept_invite,
  create_invite,
  list_memberships,
  update_membership,
} from '../src/api/business';
import { configure_http_auth, reset_http_refresh_state } from '../src/api/http';

describe('mobile owner members & invite API calls', () => {
  beforeEach(() => {
    reset_http_refresh_state();
    configure_http_auth({
      get_access_token: () => 'valid-token',
      get_refresh_token: () => 'valid-refresh',
      set_tokens: async () => undefined,
      on_auth_failure: async () => undefined,
    });
  });

  it('creates an invite and accepts it', async () => {
    global.fetch = jest.fn(async (url: string) => {
      if (url.endsWith('/invites')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            data: { membership_id: 'm-123', invite_url: 'messmate://invite/m-123' },
          }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: { id: 'm-123', status: 'active' },
        }),
      } as Response;
    }) as unknown as typeof fetch;

    const invite = await create_invite('biz-1', {
      property_id: 'prop-1',
      phone: '+919876543210',
      full_name: 'Ravi',
      role: 'member',
    });
    expect(invite.invite_url).toBe('messmate://invite/m-123');

    const accepted = await accept_invite('m-123');
    expect(accepted.status).toBe('active');
  });

  it('lists and approves a pending join request', async () => {
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: { id: 'm-2', status: 'active' } }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: [{ id: 'm-2', status: 'pending', role: 'member', phone: '+919999999999' }],
        }),
      } as Response;
    }) as unknown as typeof fetch;

    const list = await list_memberships('biz-1', { status: 'pending' });
    expect(list).toHaveLength(1);
    const updated = await update_membership('biz-1', 'm-2', { status: 'active' });
    expect(updated.status).toBe('active');
  });
});
