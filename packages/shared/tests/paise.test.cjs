const assert = require('node:assert/strict');
const test = require('node:test');
const { assert_non_negative_paise, format_inr } = require('../dist/money/paise.js');

test('format_inr formats Indian digit grouping accurately', () => {
  assert.equal(format_inr(0n), '₹0');
  assert.equal(format_inr(19900n), '₹199');
  assert.equal(format_inr(19950n), '₹199.50');
  assert.equal(format_inr(12500000n), '₹1,25,000');
  assert.equal(format_inr(12345678900n), '₹12,34,56,789');
  assert.equal(format_inr(-50005n), '-₹500.05');
});

test('assert_non_negative_paise accepts zero and positive bigints and rejects negatives', () => {
  assert.doesNotThrow(() => assert_non_negative_paise(0n));
  assert.doesNotThrow(() => assert_non_negative_paise(100n));
  assert.throws(() => assert_non_negative_paise(-1n), RangeError);
});
