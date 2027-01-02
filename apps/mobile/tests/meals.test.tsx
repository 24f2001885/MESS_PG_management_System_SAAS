import { format_rupees_from_paise } from '../app/(member)/extra-order';
import { rupees_to_paise } from '../app/(owner)/meal-plans';
import { create_meal_skips } from '../src/api/meals';
import { configure_http_auth, reset_http_refresh_state } from '../src/api/http';

describe('P2 meals, cutoffs & paise conversion', () => {
  beforeEach(() => {
    reset_http_refresh_state();
    configure_http_auth({
      get_access_token: () => 'token',
      get_refresh_token: () => 'refresh',
      set_tokens: async () => undefined,
      on_auth_failure: async () => undefined,
    });
  });

  it('converts rupees to paise exactly and formats back', () => {
    expect(rupees_to_paise('3000')).toBe(300000);
    expect(rupees_to_paise('45.5')).toBe(4550);
    expect(rupees_to_paise('12.34')).toBe(1234);
    expect(format_rupees_from_paise(8000)).toBe('₹80.00');
    expect(format_rupees_from_paise(1234)).toBe('₹12.34');
  });

  it('returns rejected CUTOFF_PASSED codes from meal-skips endpoint', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          accepted: [],
          rejected: [{ date: '2026-01-01', meal_type: 'lunch', code: 'CUTOFF_PASSED' }],
        },
      }),
    })) as unknown as typeof fetch;

    const res = await create_meal_skips('m-1', {
      dates: ['2026-01-01'],
      meal_types: ['lunch'],
    });
    expect(res.rejected[0]?.code).toBe('CUTOFF_PASSED');
  });
});
