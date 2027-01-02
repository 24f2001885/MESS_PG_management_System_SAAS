import { useCallback, useEffect, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { list_notices, type Notice } from '../../src/api/support';
import { ApiClientError } from '../../src/api/http';
import { use_session_store } from '../../src/store/session';

export default function MemberNoticesScreen() {
  const { t } = useTranslation();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [notices, set_notices] = useState<Notice[]>([]);
  const [loading, set_loading] = useState(true);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!active) {
      set_loading(false);
      return;
    }
    set_loading(true);
    set_error_msg(null);
    try {
      const data = await list_notices(active.business_id, active.property_id ?? undefined);
      set_notices(data);
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Unable to load notices.');
    } finally {
      set_loading(false);
    }
  }, [active]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('notices.title', { defaultValue: 'Notices' })}</Text>
      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}

      {loading ? (
        <Text style={styles.muted}>{t('common.loading', { defaultValue: 'Loading...' })}</Text>
      ) : notices.length === 0 ? (
        <Text style={styles.muted}>
          {t('notices.empty', { defaultValue: 'No notices posted yet.' })}
        </Text>
      ) : (
        <FlatList
          data={notices}
          keyExtractor={(n) => n.id}
          contentContainerStyle={{ gap: 10 }}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.card_title}>{item.title}</Text>
              <Text style={styles.body}>{item.body}</Text>
              <Text style={styles.muted}>{new Date(item.created_at).toLocaleString()}</Text>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: 12, backgroundColor: '#ffffff' },
  title: { fontSize: 22, fontWeight: '700', color: '#111827' },
  card: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 12, padding: 14, gap: 4 },
  card_title: { fontSize: 16, fontWeight: '700', color: '#111827' },
  body: { fontSize: 14, color: '#374151' },
  muted: { fontSize: 12, color: '#6b7280' },
  error: { color: '#b91c1c', fontSize: 14 },
});
