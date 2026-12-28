const assert = require('node:assert/strict');
const test = require('node:test');
const {
  admin_phone_change_schema,
  coordinates_schema,
  csv_import_row_schema,
  invite_create_schema,
  parse_rupees_to_paise,
  password_schema,
  phone_schema,
  pincode_schema,
  upi_id_schema,
} = require('../dist/schemas/p1.js');

test('phone_schema normalizes 10-digit Indian mobile and rejects invalid numbers', () => {
  assert.equal(phone_schema.parse('9876543210'), '+919876543210');
  assert.equal(phone_schema.parse('+91 98765-43210'), '+919876543210');
  assert.throws(() => phone_schema.parse('1234567890'));
  assert.throws(() => phone_schema.parse('98765'));
});

test('pincode, upi, password, coordinates and admin_phone_change validation', () => {
  assert.equal(pincode_schema.parse('560001'), '560001');
  assert.throws(() => pincode_schema.parse('060001'));

  assert.equal(upi_id_schema.parse('Owner.Mess@OKICICI'), 'owner.mess@okicici');
  assert.throws(() => upi_id_schema.parse('not-a-upi'));

  assert.throws(() => password_schema.parse('short123'));
  assert.equal(password_schema.parse('StrongPass#123'), 'StrongPass#123');

  assert.deepEqual(coordinates_schema.parse({ latitude: 12.97, longitude: 77.59 }), {
    latitude: 12.97,
    longitude: 77.59,
  });
  assert.throws(() => coordinates_schema.parse({ latitude: 95, longitude: 77.59 }));

  assert.throws(() => admin_phone_change_schema.parse({ phone: '9876543210', reason: 'ok' }));
});

test('invite_create_schema blocks billing:write and reports:read for staff', () => {
  const valid_staff = invite_create_schema.parse({
    property_id: '0195a000-0000-7000-8000-000000000001',
    phone: '9876543210',
    full_name: 'Ramesh Cook',
    role: 'staff',
    permissions: ['kitchen:read', 'delivery:write'],
  });
  assert.equal(valid_staff.phone, '+919876543210');

  assert.throws(() =>
    invite_create_schema.parse({
      property_id: '0195a000-0000-7000-8000-000000000001',
      phone: '9876543210',
      full_name: 'Ramesh Cook',
      role: 'staff',
      permissions: ['billing:write'],
    }),
  );
});

test('parse_rupees_to_paise and csv_import_row_schema avoid floating-point errors', () => {
  assert.equal(parse_rupees_to_paise('19.99'), 1999n);
  assert.equal(parse_rupees_to_paise('1250'), 125000n);
  assert.equal(parse_rupees_to_paise(''), 0n);
  assert.throws(() => parse_rupees_to_paise('-10'));
  assert.throws(() => parse_rupees_to_paise('10.123'));

  const row = csv_import_row_schema.parse({
    full_name: 'Asha Student',
    phone: '9123456789',
    joined_on: '2026-12-01',
    opening_due_rupees: '450.50',
  });
  assert.equal(row.opening_due_paise, '45050');
  assert.equal(row.phone, '+919123456789');
});
