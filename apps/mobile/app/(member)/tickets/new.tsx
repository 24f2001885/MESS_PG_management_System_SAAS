import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { create_ticket, type TicketCategory } from '../../../src/api/support';
import { ApiClientError } from '../../../src/api/http';
import { use_session_store } from '../../../src/store/session';

const CATEGORIES: TicketCategory[] = [
  'food',
  'hygiene',
  'room',
  'utility',
  'billing',
  'safety',
  'other',
];

export default function NewTicketScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [category, set_category] = useState<TicketCategory>('food');
  const [subject, set_subject] = useState('');
  const [body, set_body] = useState('');
  const [loading, set_loading] = useState(false);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  async function handle_submit() {
    set_error_msg(null);
    if (subject.trim().length < 3 || body.trim().length < 5) {
      set_error_msg(t('tickets.required', { defaultValue: 'Enter a subject and details.' }));
      return;
    }
    set_loading(true);
    try {
      const created = await create_ticket({
        business_id: active?.business_id ?? null,
        category,
        subject: subject.trim(),
        body: body.trim(),
      });
      router.replace(`/tickets/${created.id}`);
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Failed to create ticket.');
    } finally {
      set_loading(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>
        {t('tickets.create_title', { defaultValue: 'New Support Ticket' })}
      </Text>

      <View style={styles.chips}>
        {CATEGORIES.map((cat) => (
          <Pressable
            key={cat}
            accessibilityRole="button"
            onPress={() => set_category(cat)}
            style={[styles.chip, category === cat && styles.chip_active]}
          >
            <Text style={styles.chip_text}>{cat}</Text>
          </Pressable>
        ))}
      </View>

      <TextInput
        value={subject}
        onChangeText={set_subject}
        placeholder={t('tickets.subject', { defaultValue: 'Subject' })}
        style={styles.input}
      />

      <TextInput
        value={body}
        onChangeText={set_body}
        placeholder={t('tickets.body', { defaultValue: 'Describe the issue...' })}
        multiline
        numberOfLines={4}
        style={[styles.input, styles.textarea]}
      />

      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}

      <Pressable
        accessibilityRole="button"
        disabled={loading}
        onPress={() => void handle_submit()}
        style={styles.primary_btn}
      >
        <Text style={styles.primary_btn_text}>
          {loading
            ? t('common.loading', { defaultValue: 'Submitting...' })
            : t('common.submit', { defaultValue: 'Submit ticket' })}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, gap: 12, backgroundColor: '#ffffff' },
  title: { fontSize: 22, fontWeight: '700', color: '#111827' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#d1d5db',
    justifyContent: 'center',
  },
  chip_active: { borderColor: '#ea580c', backgroundColor: '#fff7ed' },
  chip_text: { fontSize: 13, fontWeight: '600', color: '#111827', textTransform: 'capitalize' },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  textarea: { minHeight: 110, paddingTop: 12, textAlignVertical: 'top' },
  primary_btn: {
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary_btn_text: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  error: { color: '#b91c1c', fontSize: 14 },
});
