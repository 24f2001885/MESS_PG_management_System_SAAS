const test = require('node:test');
const assert = require('node:assert/strict');
const {
  meal_plan_create_schema,
  meal_cutoff_put_schema,
  meal_skip_create_schema,
  extra_order_create_schema,
  device_token_schema,
  ticket_create_schema,
} = require('../dist/schemas/p2.js');

test('meal_plan_create_schema accepts non-negative integer paise and rejects negative', () => {
  const ok = meal_plan_create_schema.safeParse({
    name: 'Full Tiffin',
    meal_types: ['breakfast', 'lunch', 'dinner'],
    monthly_price_paise: 300000,
    skip_credit_paise: 4000,
    min_skip_days: 1,
    extra_price_paise: 6000,
  });
  assert.equal(ok.success, true);

  const bad = meal_plan_create_schema.safeParse({
    name: 'Bad',
    meal_types: ['lunch'],
    monthly_price_paise: -10,
    skip_credit_paise: 0,
  });
  assert.equal(bad.success, false);
});

test('meal_cutoff_put_schema validates HH:MM and day_offset [-2, 0]', () => {
  const ok = meal_cutoff_put_schema.safeParse({
    cutoffs: [{ meal_type: 'breakfast', cutoff_time: '21:30', day_offset: -1 }],
  });
  assert.equal(ok.success, true);

  const bad_time = meal_cutoff_put_schema.safeParse({
    cutoffs: [{ meal_type: 'breakfast', cutoff_time: '25:00', day_offset: 0 }],
  });
  assert.equal(bad_time.success, false);

  const bad_offset = meal_cutoff_put_schema.safeParse({
    cutoffs: [{ meal_type: 'breakfast', cutoff_time: '08:00', day_offset: 1 }],
  });
  assert.equal(bad_offset.success, false);
});

test('meal_skip_create_schema, extra_order_create_schema, device_token_schema and ticket_create_schema validate', () => {
  assert.equal(
    meal_skip_create_schema.safeParse({
      dates: ['2027-02-01'],
      meal_types: ['lunch'],
    }).success,
    true,
  );
  assert.equal(
    meal_skip_create_schema.safeParse({
      dates: ['2027-02-30'],
      meal_types: ['lunch'],
    }).success,
    false,
  );
  assert.equal(
    extra_order_create_schema.safeParse({
      meal_date: '2027-02-01',
      meal_type: 'dinner',
      quantity: 2,
    }).success,
    true,
  );
  assert.equal(
    device_token_schema.safeParse({
      token: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
      platform: 'android',
    }).success,
    true,
  );
  assert.equal(
    ticket_create_schema.safeParse({
      category: 'safety',
      subject: 'Water leak',
      body: 'Pipe leaking near kitchen.',
    }).success,
    true,
  );
});
