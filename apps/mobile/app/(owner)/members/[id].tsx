import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { update_membership } from '../../../src/api/business';
import { ApiClientError } from '../../../src/api/http';
import { use_session_store } from '../../../src/store/session';

// Staff NEVER receive billing:write or reports:read (TDR 1.3).
const ALLOWED_STAFF_PERMISSIONS = [
  'menu:write',
  'kitchen:read',
  'delivery:write',
  'members:write',
  'payments:record',
] as const;

export default function MemberDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [permissions, set_permissions] = useState<string[]>([]);
  const [saving, set_saving] = useState(false);
  const [error_msg, set_error_msg] = useState<string | null>(null);
  const [saved_msg, set_saved_msg] = useState<string | null>(null);

  if (active && active.role !== 'owner') {
    return (
      <View style={styles.container}>
        <Text style={styles.error}>
          {t('members.owner_only', { defaultValue: 'Only owners can manage member permissions.' })}
        </Text>
      </View>
    );
  }

  function toggle_perm(perm: string) {
    set_permissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  }

  async function handle_save() {
    if (!active?.business_id || !id) return;
    set_saving(true);
    set_error_msg(null);
    set_saved_msg(null);
    try {
      await update_membership(active.business_id, id, { permissions });
      set_saved_msg(t('common.saved', { defaultValue: 'Permissions updated.' }));
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Failed to save permissions.');
    } finally {
      set_saving(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>
        {t('members.permissions_title', { defaultValue: 'Staff Permissions' })}
      </Text>
      <Text style={styles.muted}>{`Membership ID: ${id}`}</Text>

      {ALLOWED_STAFF_PERMISSIONS.map((perm) => (
        <View key={perm} style={styles.perm_row}>
          <Text style={styles.perm_label}>{perm}</Text>
          <Switch value={permissions.includes(perm)} onValueChange={() => toggle_perm(perm)} />
        </View>
      ))}

      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}
      {saved_msg ? <Text style={styles.success}>{saved_msg}</Text> : null}

      <Pressable
        accessibilityRole="button"
        disabled={saving}
        onPress={() => void handle_save()}
        style={styles.primary_btn}
      >
        <Text style={styles.primary_btn_text}>
          {saving
            ? t('common.loading', { defaultValue: 'Saving...' })
            : t('common.save', { defaultValue: 'Save permissions' })}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.back()}
        style={styles.secondary_btn}
      >
        <Text style={styles.secondary_text}>{t('common.back', { defaultValue: 'Back' })}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, gap: 12, backgroundColor: '#ffffff' },
  title: { fontSize: 22, fontWeight: '700', color: '#111827' },
  muted: { fontSize: 13, color: '#6b7280' },
  perm_row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  perm_label: { fontSize: 15, fontWeight: '600', color: '#111827' },
  primary_btn: {
    marginTop: 8,
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary_btn_text: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  secondary_btn: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d1d5db',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondary_text: { color: '#111827', fontSize: 15, fontWeight: '600' },
  error: { color: '#b91c1c', fontSize: 14 },
  success: { color: '#15803d', fontSize: 14 },
});
