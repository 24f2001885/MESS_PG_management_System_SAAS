export function assert_non_negative_paise(paise: bigint): void {
  if (typeof paise !== 'bigint') {
    throw new TypeError('Money amount must be a bigint in paise.');
  }
  if (paise < 0n) {
    throw new RangeError('Money amount in paise cannot be negative.');
  }
}

function group_indian_digits(digits: string): string {
  if (digits.length <= 3) {
    return digits;
  }
  const last_three = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const grouped_rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${grouped_rest},${last_three}`;
}

export function format_inr(paise: bigint): string {
  const is_negative = paise < 0n;
  const abs_paise = is_negative ? -paise : paise;
  const rupees = abs_paise / 100n;
  const rem_paise = abs_paise % 100n;

  const rupees_text = group_indian_digits(rupees.toString());
  const sign = is_negative ? '-' : '';

  if (rem_paise === 0n) {
    return `${sign}₹${rupees_text}`;
  }

  return `${sign}₹${rupees_text}.${rem_paise.toString().padStart(2, '0')}`;
}
