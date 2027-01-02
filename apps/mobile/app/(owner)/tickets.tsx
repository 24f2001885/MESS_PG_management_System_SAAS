import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { list_tickets, type Ticket } from '../../src/api/support';
import { ApiClientError } from '../../src/api/http';

export default function OwnerTicketsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const [tickets, set_tickets] = useState<Ticket[]>([]);
  const [loading, set_loading] = useState(true);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  const load = useCallback(async () => {
    set_loading(true);
    set_error_msg(null);
    try {
      const data = await list_tickets();
      // Pin urgent safety tickets first.
      const sorted = [...data].sort((a, b) => {
        const au = a.category === 'safety' ? 1 : 0;
        const bu = b.category === 'safety' ? 1 : 0;
        return bu - au;
      });
      set_tickets(sorted);
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Unable to load tickets.');
    } finally {
      set_loading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        {t('tickets.inbox_title', { defaultValue: 'Tickets Inbox' })}
      </Text>
      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}

      {loading ? (
        <Text style={styles.muted}>{t('common.loading', { defaultValue: 'Loading...' })}</Text>
      ) : tickets.length === 0 ? (
        <Text style={styles.muted}>
          {t('tickets.empty', { defaultValue: 'No tickets in inbox.' })}
        </Text>
      ) : (
        <FlatList
          data={tickets}
          keyExtractor={(tk) => tk.id}
          contentContainerStyle={{ gap: 10 }}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(`/tickets/${item.id}`)}
              style={[styles.card, item.category === 'safety' && styles.urgent_card]}
            >
              <Text style={styles.card_title}>{item.subject}</Text>
              <Text style={styles.muted}>
                {`${item.category === 'safety' ? 'URGENT · ' : ''}${item.category} · ${item.status}`}
              </Text>
            </Pressable>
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
  urgent_card: { borderColor: '#dc2626', backgroundColor: '#fef2f2' },
  card_title: { fontSize: 16, fontWeight: '600', color: '#111827' },
  muted: { fontSize: 13, color: '#6b7280' },
  error: { color: '#b91c1c', fontSize: 14 },
});
