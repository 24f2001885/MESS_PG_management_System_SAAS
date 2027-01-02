import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { list_deliveries, mark_delivery_delivered, type DeliveryItem } from '../../src/api/meals';
import {
  cache_delivery_snapshot,
  enqueue_delivery_tick,
  flush_delivery_queue,
  get_cached_delivery_snapshot,
  is_delivery_tick_queued,
} from '../../src/offline/delivery-queue';
import { use_session_store } from '../../src/store/session';

export default function DeliveryScreen() {
  const { t } = useTranslation();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [items, set_items] = useState<DeliveryItem[]>([]);
  const [loading, set_loading] = useState(true);
  const [sync_msg, set_sync_msg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!active?.business_id || !active?.property_id) {
      set_loading(false);
      return;
    }
    const date = new Date().toISOString().slice(0, 10);
    const cache_key = `${active.business_id}:${active.property_id}:${date}:lunch`;
    set_loading(true);
    try {
      await flush_delivery_queue();
      const data = await list_deliveries(active.business_id, {
        property_id: active.property_id,
        date,
        meal_type: 'lunch',
      });
      set_items(data);
      cache_delivery_snapshot(cache_key, { items: data, kitchen_count: null });
    } catch {
      const cached = get_cached_delivery_snapshot(cache_key);
      if (cached) {
        set_items(cached.items);
      }
    } finally {
      set_loading(false);
    }
  }, [active]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handle_tick(item: DeliveryItem) {
    if (!active?.business_id) return;
    set_items((prev) => prev.map((d) => (d.id === item.id ? { ...d, delivered: true } : d)));
    try {
      await mark_delivery_delivered(active.business_id, item.id, true);
      set_sync_msg(null);
    } catch {
      enqueue_delivery_tick(active.business_id, item.id, true);
      set_sync_msg(t('delivery.queued', { defaultValue: 'Waiting to sync when back online.' }));
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        {t('delivery.title', { defaultValue: 'Delivery Checklist' })}
      </Text>
      {sync_msg ? <Text style={styles.offline}>{sync_msg}</Text> : null}

      {loading ? (
        <Text style={styles.muted}>{t('common.loading', { defaultValue: 'Loading...' })}</Text>
      ) : items.length === 0 ? (
        <Text style={styles.muted}>
          {t('delivery.empty', { defaultValue: 'No deliveries scheduled.' })}
        </Text>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(d) => d.id}
          contentContainerStyle={{ gap: 10 }}
          renderItem={({ item }) => {
            const queued = active?.business_id
              ? is_delivery_tick_queued(active.business_id, item.id)
              : false;
            return (
              <View style={styles.card}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.member_name}</Text>
                  <Text style={styles.muted}>{item.delivery_address ?? 'No address'}</Text>
                  <Text style={styles.muted}>{`Boxes: ${item.box_count}`}</Text>
                  {queued ? <Text style={styles.offline}>Waiting to sync</Text> : null}
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={item.delivered}
                  onPress={() => void handle_tick(item)}
                  style={[styles.tick_btn, item.delivered && styles.tick_done]}
                >
                  <Text style={styles.tick_text}>{item.delivered ? 'Done' : 'Deliver'}</Text>
                </Pressable>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: 12, backgroundColor: '#ffffff' },
  title: { fontSize: 22, fontWeight: '700', color: '#111827' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    padding: 14,
  },
  name: { fontSize: 16, fontWeight: '600', color: '#111827' },
  muted: { fontSize: 13, color: '#6b7280' },
  offline: {
    fontSize: 12,
    color: '#92400e',
    backgroundColor: '#fef3c7',
    padding: 6,
    borderRadius: 6,
  },
  tick_btn: {
    minHeight: 48,
    minWidth: 84,
    borderRadius: 10,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tick_done: { backgroundColor: '#16a34a' },
  tick_text: { color: '#ffffff', fontWeight: '700' },
});
