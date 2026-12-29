import { useState } from 'react';
import { Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { create_invite } from '../../../src/api/business';
import { ApiClientError } from '../../../src/api/http';
import { use_session_store } from '../../../src/store/session';

export default function InviteMemberScreen() {
  const { t } = useTranslation();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [property_id, set_property_id] = useState(active?.property_id ?? '');
  const [full_name, set_full_name] = useState('');
  const [phone, set_phone] = useState('');
  const [role, set_role] = useState<'member' | 'staff'>('member');
  const [invite_url, set_invite_url] = useState<string | null>(null);
  const [loading, set_loading] = useState(false);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  async function handle_invite() {
    if (!active?.business_id) return;
    set_error_msg(null);
    set_loading(true);
    try {
      const res = await create_invite(active.business_id, {
        property_id: property_id.trim(),
        full_name: full_name.trim(),
        phone: phone.trim(),
        role,
      });
      set_invite_url(res.invite_url);
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Failed to create invite.');
    } finally {
      set_loading(false);
    }
  }

  async function handle_share() {
    if (!invite_url) return;
    await Share.share({ message: invite_url, url: invite_url });
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        {t('invite.create_title', { defaultValue: 'Invite member or staff' })}
      </Text>

      <Text style={styles.label}>{t('invite.property_id', { defaultValue: 'Property ID' })}</Text>
      <TextInput value={property_id} onChangeText={set_property_id} style={styles.input} />

      <Text style={styles.label}>{t('auth.full_name', { defaultValue: 'Full name' })}</Text>
      <TextInput
        value={full_name}
        onChangeText={set_full_name}
        placeholder="Rahul Verma"
        style={styles.input}
      />

      <Text style={styles.label}>{t('auth.phone_label', { defaultValue: 'Mobile number' })}</Text>
      <TextInput
        value={phone}
        onChangeText={set_phone}
        keyboardType="phone-pad"
        placeholder="+919876543210"
        style={styles.input}
      />

      <View style={styles.role_row}>
        <Pressable
          accessibilityRole="button"
          onPress={() => set_role('member')}
          style={[styles.role_btn, role === 'member' && styles.role_active]}
        >
          <Text style={styles.role_text}>Member</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => set_role('staff')}
          style={[styles.role_btn, role === 'staff' && styles.role_active]}
        >
          <Text style={styles.role_text}>Staff</Text>
        </Pressable>
      </View>

      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}

      <Pressable
        accessibilityRole="button"
        disabled={loading}
        onPress={() => void handle_invite()}
        style={styles.primary_btn}
      >
        <Text style={styles.primary_btn_text}>
          {loading
            ? t('common.loading', { defaultValue: 'Creating...' })
            : t('invite.create_cta', { defaultValue: 'Create invite' })}
        </Text>
      </Pressable>

      {invite_url && (
        <View style={styles.result_box}>
          <Text style={styles.result_label}>
            {t('invite.link_ready', { defaultValue: 'Invite link ready:' })}
          </Text>
          <Text selectable style={styles.result_url}>
            {invite_url}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void handle_share()}
            style={styles.secondary_btn}
          >
            <Text style={styles.secondary_text}>
              {t('common.share', { defaultValue: 'Share invite' })}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 12, backgroundColor: '#ffffff' },
  title: { fontSize: 22, fontWeight: '700', color: '#111827' },
  label: { fontSize: 14, fontWeight: '600', color: '#374151' },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  role_row: { flexDirection: 'row', gap: 10 },
  role_btn: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  role_active: { borderColor: '#ea580c', backgroundColor: '#fff7ed' },
  role_text: { fontSize: 15, fontWeight: '600', color: '#111827' },
  primary_btn: {
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary_btn_text: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  result_box: {
    marginTop: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#16a34a',
    borderRadius: 12,
    gap: 8,
  },
  result_label: { fontSize: 14, fontWeight: '700', color: '#15803d' },
  result_url: { fontSize: 13, color: '#111827' },
  secondary_btn: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#d1d5db',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondary_text: { color: '#111827', fontWeight: '600' },
  error: { color: '#b91c1c', fontSize: 14 },
});
