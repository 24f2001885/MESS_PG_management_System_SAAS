import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { get_kitchen_counts, type KitchenCount, type MealType } from '../../src/api/meals';
import {
  cache_delivery_snapshot,
  get_cached_delivery_snapshot,
} from '../../src/offline/delivery-queue';
import { use_session_store } from '../../src/store/session';

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner'];

export default function KitchenScreen() {
  const { t } = useTranslation();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [meal_type, set_meal_type] = useState<MealType>('lunch');
  const [counts, set_counts] = useState<KitchenCount | null>(null);
  const [offline_at, set_offline_at] = useState<string | null>(null);
  const [loading, set_loading] = useState(true);

  const load = useCallback(async () => {
    if (!active?.business_id || !active?.property_id) {
      set_loading(false);
      return;
    }
    const date = new Date().toISOString().slice(0, 10);
    const cache_key = `${active.business_id}:${active.property_id}:${date}:${meal_type}`;
    set_loading(true);
    try {
      const data = await get_kitchen_counts(active.business_id, {
        property_id: active.property_id,
        date,
        meal_type,
      });
      set_counts(data);
      set_offline_at(null);
      cache_delivery_snapshot(cache_key, { items: [], kitchen_count: data });
    } catch {
      const cached = get_cached_delivery_snapshot(cache_key);
      if (cached?.kitchen_count) {
        set_counts(cached.kitchen_count);
        set_offline_at(cached.last_updated);
      }
    } finally {
      set_loading(false);
    }
  }, [active, meal_type]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('kitchen.title', { defaultValue: 'Kitchen Counts' })}</Text>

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

      {offline_at && (
        <Text
          style={styles.offline_banner}
        >{`Offline cache · last updated ${new Date(offline_at).toLocaleTimeString()}`}</Text>
      )}

      {loading ? (
        <Text style={styles.muted}>{t('common.loading', { defaultValue: 'Loading...' })}</Text>
      ) : counts ? (
        <View style={styles.stats}>
          <View style={styles.stat_box}>
            <Text style={styles.stat_val}>{counts.regular}</Text>
            <Text style={styles.muted}>Regular</Text>
          </View>
          <View style={styles.stat_box}>
            <Text style={styles.stat_val}>{counts.skipped}</Text>
            <Text style={styles.muted}>Skipped</Text>
          </View>
          <View style={styles.stat_box}>
            <Text style={styles.stat_val}>{counts.extra}</Text>
            <Text style={styles.muted}>Extra</Text>
          </View>
          <View style={[styles.stat_box, styles.total_box]}>
            <Text style={styles.stat_val}>{counts.total}</Text>
            <Text style={styles.total_lbl}>Cook For</Text>
          </View>
        </View>
      ) : (
        <Text style={styles.muted}>
          {t('kitchen.empty', { defaultValue: 'No counts available yet.' })}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: 14, backgroundColor: '#ffffff' },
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
  chip_text: { fontWeight: '600', fontSize: 13 },
  offline_banner: {
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#fef3c7',
    color: '#92400e',
    fontSize: 13,
  },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat_box: {
    width: '48%',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    gap: 4,
  },
  total_box: { borderColor: '#ea580c', backgroundColor: '#fff7ed' },
  stat_val: { fontSize: 28, fontWeight: '700', color: '#111827' },
  total_lbl: { fontSize: 13, fontWeight: '700', color: '#ea580c' },
  muted: { fontSize: 13, color: '#6b7280' },
});
