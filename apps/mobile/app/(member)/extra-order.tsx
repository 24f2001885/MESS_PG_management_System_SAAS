import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { create_extra_order, type MealType } from '../../src/api/meals';
import { ApiClientError } from '../../src/api/http';
import { use_session_store } from '../../src/store/session';

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner'];
const DEFAULT_EXTRA_PAISE = 8000;

export function format_rupees_from_paise(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rem = Math.abs(paise % 100)
    .toString()
    .padStart(2, '0');
  return `₹${rupees}.${rem}`;
}

export default function ExtraOrderScreen() {
  const { t } = useTranslation();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [meal_type, set_meal_type] = useState<MealType>('lunch');
  const [quantity, set_quantity] = useState(1);
  const [loading, set_loading] = useState(false);
  const [msg, set_msg] = useState<string | null>(null);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  const total_paise = quantity * DEFAULT_EXTRA_PAISE;

  async function handle_order() {
    if (!active) return;
    set_loading(true);
    set_msg(null);
    set_error_msg(null);
    const meal_date = new Date().toISOString().slice(0, 10);
    try {
      await create_extra_order(active.id, { meal_date, meal_type, quantity });
      set_msg(t('meals.extra_order_placed', { defaultValue: 'Extra meal order placed.' }));
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Failed to place extra order.');
    } finally {
      set_loading(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        {t('meals.extra_order', { defaultValue: 'Extra Meal Order' })}
      </Text>

      <View style={styles.row}>
        {MEAL_TYPES.map((mt) => (
          <Pressable
            key={mt}
            accessibilityRole="button"
            onPress={() => set_meal_type(mt)}
            style={[styles.chip, meal_type === mt && styles.chip_active]}
          >
            <Text style={styles.chip_text}>{mt.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.qty_row}>
        <Pressable
          accessibilityRole="button"
          onPress={() => set_quantity((q) => Math.max(1, q - 1))}
          style={styles.qty_btn}
        >
          <Text style={styles.qty_text}>-</Text>
        </Pressable>
        <Text style={styles.qty_value}>{quantity}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => set_quantity((q) => Math.min(10, q + 1))}
          style={styles.qty_btn}
        >
          <Text style={styles.qty_text}>+</Text>
        </Pressable>
      </View>

      <Text style={styles.total}>{`Total: ${format_rupees_from_paise(total_paise)}`}</Text>

      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}
      {msg ? <Text style={styles.success}>{msg}</Text> : null}

      <Pressable
        accessibilityRole="button"
        disabled={loading}
        onPress={() => void handle_order()}
        style={styles.primary_btn}
      >
        <Text style={styles.primary_btn_text}>
          {loading
            ? t('common.loading', { defaultValue: 'Placing...' })
            : t('meals.place_order', { defaultValue: 'Place extra order' })}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 16, backgroundColor: '#ffffff' },
  title: { fontSize: 22, fontWeight: '700', color: '#111827' },
  row: { flexDirection: 'row', gap: 8 },
  chip: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip_active: { borderColor: '#ea580c', backgroundColor: '#fff7ed' },
  chip_text: { fontWeight: '600', color: '#111827', fontSize: 13 },
  qty_row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20 },
  qty_btn: {
    width: 52,
    height: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d1d5db',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qty_text: { fontSize: 22, fontWeight: '700' },
  qty_value: { fontSize: 24, fontWeight: '700', minWidth: 32, textAlign: 'center' },
  total: { fontSize: 20, fontWeight: '700', textAlign: 'center', color: '#111827' },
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
