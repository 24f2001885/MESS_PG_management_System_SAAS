import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  list_memberships,
  update_membership,
  type BusinessMembership,
} from '../../../src/api/business';
import { ApiClientError } from '../../../src/api/http';
import { use_session_store } from '../../../src/store/session';

const STATUS_SYMBOL: Record<BusinessMembership['status'], string> = {
  active: '✓',
  pending: '⏳',
  invited: '✉',
  on_notice: '!',
  left: '×',
};

export default function MembersListScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];
  const business_id = active?.business_id ?? '';

  const [items, set_items] = useState<BusinessMembership[]>([]);
  const [loading, set_loading] = useState(true);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!business_id) {
      set_loading(false);
      return;
    }
    set_loading(true);
    set_error_msg(null);
    try {
      const data = await list_memberships(business_id);
      set_items(data);
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Failed to load members.');
    } finally {
      set_loading(false);
    }
  }, [business_id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handle_status(id: string, status: 'active' | 'left') {
    if (!business_id) return;
    try {
      await update_membership(business_id, id, { status });
      await load();
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Update failed.');
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>{t('members.title', { defaultValue: 'Members & Staff' })}</Text>
        <View style={styles.header_actions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/(owner)/members/invite')}
            style={styles.small_btn}
          >
            <Text style={styles.small_btn_text}>
              {t('members.invite', { defaultValue: 'Invite' })}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/(owner)/import')}
            style={styles.small_outline_btn}
          >
            <Text style={styles.small_outline_text}>
              {t('members.import', { defaultValue: 'CSV' })}
            </Text>
          </Pressable>
        </View>
      </View>

      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}

      {loading ? (
        <Text style={styles.muted}>{t('common.loading', { defaultValue: 'Loading...' })}</Text>
      ) : items.length === 0 ? (
        <Text style={styles.muted}>
          {t('members.empty', { defaultValue: 'No members yet. Invite someone or import a CSV.' })}
        </Text>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ gap: 10 }}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(`/(owner)/members/${item.id}`)}
              style={styles.card}
            >
              <View style={styles.card_row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.full_name ?? item.phone}</Text>
                  <Text style={styles.muted}>{`${item.role} · ${item.phone}`}</Text>
                </View>
                <Text style={styles.badge}>{`${STATUS_SYMBOL[item.status]} ${item.status}`}</Text>
              </View>
              {item.status === 'pending' && (
                <View style={styles.pending_actions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void handle_status(item.id, 'active')}
                    style={styles.approve_btn}
                  >
                    <Text style={styles.approve_text}>
                      {t('members.approve', { defaultValue: 'Approve' })}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void handle_status(item.id, 'left')}
                    style={styles.reject_btn}
                  >
                    <Text style={styles.reject_text}>
                      {t('members.reject', { defaultValue: 'Reject' })}
                    </Text>
                  </Pressable>
                </View>
              )}
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: 12, backgroundColor: '#ffffff' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  header_actions: { flexDirection: 'row', gap: 8 },
  title: { fontSize: 22, fontWeight: '700', color: '#111827' },
  small_btn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#ea580c',
    justifyContent: 'center',
  },
  small_btn_text: { color: '#ffffff', fontWeight: '700' },
  small_outline_btn: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#d1d5db',
    justifyContent: 'center',
  },
  small_outline_text: { color: '#111827', fontWeight: '600' },
  card: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 12, padding: 14, gap: 8 },
  card_row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 16, fontWeight: '600', color: '#111827' },
  muted: { fontSize: 13, color: '#6b7280' },
  badge: { fontSize: 12, fontWeight: '700', color: '#374151', textTransform: 'uppercase' },
  pending_actions: { flexDirection: 'row', gap: 8 },
  approve_btn: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: '#16a34a',
    justifyContent: 'center',
  },
  approve_text: { color: '#ffffff', fontWeight: '700' },
  reject_btn: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#dc2626',
    justifyContent: 'center',
  },
  reject_text: { color: '#dc2626', fontWeight: '700' },
  error: { color: '#b91c1c', fontSize: 14 },
});
