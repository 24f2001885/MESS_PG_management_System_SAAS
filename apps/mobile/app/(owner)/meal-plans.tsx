import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { useTranslation } from 'react-i18next';
import { create_meal_plan } from '../../src/api/meals';
import { ApiClientError } from '../../src/api/http';
import { use_session_store } from '../../src/store/session';

export function rupees_to_paise(input: string): number {
  const cleaned = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    throw new Error('Invalid rupee amount');
  }
  const [rupees_str = '0', paise_str = ''] = cleaned.split('.');
  const paise_padded = paise_str.padEnd(2, '0');
  return Number.parseInt(rupees_str, 10) * 100 + Number.parseInt(paise_padded, 10);
}

export default function MealPlansScreen() {
  const { t } = useTranslation();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [name, set_name] = useState('Full Day Plan');
  const [monthly_rupees, set_monthly_rupees] = useState('3000');
  const [skip_credit_rupees, set_skip_credit_rupees] = useState('40');
  const [extra_rupees, set_extra_rupees] = useState('80');
  const [msg, set_msg] = useState<string | null>(null);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  async function handle_create() {
    if (!active?.business_id) return;
    set_msg(null);
    set_error_msg(null);
    try {
      await create_meal_plan(active.business_id, {
        name: name.trim(),
        meal_types: ['breakfast', 'lunch', 'dinner'],
        monthly_price_paise: rupees_to_paise(monthly_rupees),
        skip_credit_paise: rupees_to_paise(skip_credit_rupees),
        min_skip_days: 1,
        extra_price_paise: rupees_to_paise(extra_rupees),
      });
      set_msg(t('plans.created', { defaultValue: 'Meal plan created.' }));
    } catch (err: unknown) {
      set_error_msg(
        err instanceof ApiClientError || err instanceof Error
          ? err.message
          : 'Failed to create plan.',
      );
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>{t('plans.title', { defaultValue: 'Meal Plans' })}</Text>
      <TextInput
        value={name}
        onChangeText={set_name}
        placeholder="Plan name"
        style={styles.input}
      />
      <TextInput
        value={monthly_rupees}
        onChangeText={set_monthly_rupees}
        keyboardType="decimal-pad"
        placeholder="Monthly price (₹)"
        style={styles.input}
      />
      <TextInput
        value={skip_credit_rupees}
        onChangeText={set_skip_credit_rupees}
        keyboardType="decimal-pad"
        placeholder="Skip credit (₹)"
        style={styles.input}
      />
      <TextInput
        value={extra_rupees}
        onChangeText={set_extra_rupees}
        keyboardType="decimal-pad"
        placeholder="Extra meal price (₹)"
        style={styles.input}
      />
      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}
      {msg ? <Text style={styles.success}>{msg}</Text> : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => void handle_create()}
        style={styles.primary_btn}
      >
        <Text style={styles.primary_btn_text}>
          {t('plans.create', { defaultValue: 'Create meal plan' })}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, gap: 12, backgroundColor: '#ffffff' },
  title: { fontSize: 22, fontWeight: '700', color: '#111827' },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  primary_btn: {
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary_btn_text: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  error: { color: '#b91c1c', fontSize: 14 },
  success: { color: '#15803d', fontSize: 14 },
});
