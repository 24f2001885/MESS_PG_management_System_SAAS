import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  get_ticket,
  post_ticket_message,
  update_ticket_status,
  type Ticket,
  type TicketStatus,
} from '../../src/api/support';
import { ApiClientError } from '../../src/api/http';
import { use_session_store } from '../../src/store/session';

export function get_allowed_ticket_actions(params: {
  status: TicketStatus;
  is_creator: boolean;
  is_owner_or_staff: boolean;
}): TicketStatus[] {
  const actions: TicketStatus[] = [];
  if (params.is_owner_or_staff) {
    if (params.status === 'open') actions.push('acknowledged');
    if (params.status === 'acknowledged') actions.push('resolved');
    if (params.status === 'resolved') actions.push('closed');
  }
  if (params.is_creator && params.status === 'resolved') {
    actions.push('open');
  }
  return actions;
}

export default function TicketThreadScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = use_session_store((s) => s.user);
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [ticket, set_ticket] = useState<Ticket | null>(null);
  const [reply, set_reply] = useState('');
  const [loading, set_loading] = useState(true);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    set_loading(true);
    set_error_msg(null);
    try {
      const data = await get_ticket(id);
      set_ticket(data);
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Unable to load ticket.');
    } finally {
      set_loading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handle_send_reply() {
    if (!id || !reply.trim()) return;
    try {
      await post_ticket_message(id, { body: reply.trim() });
      set_reply('');
      await load();
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Could not send reply.');
    }
  }

  async function handle_status(next_status: TicketStatus) {
    if (!id) return;
    try {
      await update_ticket_status(id, next_status);
      await load();
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Could not update status.');
    }
  }

  if (loading) {
    return (
      <View style={styles.container}>
        <Text style={styles.muted}>{t('common.loading', { defaultValue: 'Loading...' })}</Text>
      </View>
    );
  }

  if (!ticket) {
    return (
      <View style={styles.container}>
        <Text style={styles.error}>{error_msg ?? 'Ticket not found.'}</Text>
      </View>
    );
  }

  const actions = get_allowed_ticket_actions({
    status: ticket.status,
    is_creator: user?.id === ticket.creator_user_id,
    is_owner_or_staff: active?.role === 'owner' || active?.role === 'staff',
  });

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{ticket.subject}</Text>
      <Text style={styles.muted}>{`${ticket.category} · ${ticket.status}`}</Text>
      <Text style={styles.body}>{ticket.body}</Text>

      {actions.length > 0 && (
        <View style={styles.action_row}>
          {actions.map((status) => (
            <Pressable
              key={status}
              accessibilityRole="button"
              onPress={() => void handle_status(status)}
              style={styles.status_btn}
            >
              <Text style={styles.status_text}>{status === 'open' ? 'Reopen' : status}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}

      <FlatList
        data={ticket.messages ?? []}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ gap: 8, paddingVertical: 8 }}
        renderItem={({ item }) => (
          <View style={styles.msg_card}>
            <Text style={styles.msg_sender}>{item.sender_name ?? item.sender_user_id}</Text>
            <Text style={styles.body}>{item.body}</Text>
          </View>
        )}
      />

      <View style={styles.reply_row}>
        <TextInput
          value={reply}
          onChangeText={set_reply}
          placeholder="Write a reply..."
          style={styles.reply_input}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => void handle_send_reply()}
          style={styles.send_btn}
        >
          <Text style={styles.send_text}>Send</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: 10, backgroundColor: '#ffffff' },
  title: { fontSize: 20, fontWeight: '700', color: '#111827' },
  body: { fontSize: 14, color: '#374151' },
  muted: { fontSize: 13, color: '#6b7280' },
  error: { color: '#b91c1c', fontSize: 13 },
  action_row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  status_btn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#ea580c',
    justifyContent: 'center',
  },
  status_text: { color: '#ea580c', fontWeight: '700', textTransform: 'capitalize' },
  msg_card: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 10, padding: 12, gap: 4 },
  msg_sender: { fontSize: 12, fontWeight: '700', color: '#374151' },
  reply_row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  reply_input: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  send_btn: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: '#ea580c',
    justifyContent: 'center',
  },
  send_text: { color: '#ffffff', fontWeight: '700' },
});
