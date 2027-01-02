import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { useTranslation } from 'react-i18next';
import { create_notice } from '../../src/api/support';
import { ApiClientError } from '../../src/api/http';
import { use_session_store } from '../../src/store/session';

export default function OwnerPostNoticeScreen() {
  const { t } = useTranslation();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [title, set_title] = useState('');
  const [body, set_body] = useState('');
  const [msg, set_msg] = useState<string | null>(null);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  async function handle_post() {
    if (!active?.business_id || !active?.property_id) return;
    set_msg(null);
    set_error_msg(null);
    if (title.trim().length < 2) {
      set_error_msg('Notice title is required.');
      return;
    }
    try {
      await create_notice(active.business_id, {
        property_id: active.property_id,
        title: title.trim(),
        body: body.trim(),
      });
      set_title('');
      set_body('');
      set_msg(t('notices.posted', { defaultValue: 'Notice posted.' }));
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Failed to post notice.');
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>
        {t('notices.post_title', { defaultValue: 'Post Property Notice' })}
      </Text>
      <TextInput
        value={title}
        onChangeText={set_title}
        placeholder="Notice title"
        style={styles.input}
      />
      <TextInput
        value={body}
        onChangeText={set_body}
        placeholder="Write notice details..."
        multiline
        style={[styles.input, { minHeight: 120, paddingTop: 12, textAlignVertical: 'top' }]}
      />
      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}
      {msg ? <Text style={styles.success}>{msg}</Text> : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => void handle_post()}
        style={styles.primary_btn}
      >
        <Text style={styles.primary_btn_text}>
          {t('common.post', { defaultValue: 'Post notice' })}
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
