import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { delete_me, logout_current_session, request_otp, update_me } from '../src/api/auth';
import { ApiClientError } from '../src/api/http';
import { use_session_store } from '../src/store/session';

export default function ProfileScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const user = use_session_store((s) => s.user);
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const set_active_membership = use_session_store((s) => s.set_active_membership);
  const sign_out = use_session_store((s) => s.sign_out);

  const [full_name, set_full_name] = useState(user?.full_name ?? '');
  const [new_password, set_new_password] = useState('');
  const [delete_otp, set_delete_otp] = useState('');
  const [otp_sent, set_otp_sent] = useState(false);
  const [status_msg, set_status_msg] = useState<string | null>(null);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  async function handle_save_profile() {
    set_error_msg(null);
    set_status_msg(null);
    try {
      await update_me({
        full_name: full_name.trim() || undefined,
        language: i18n.language === 'hi' ? 'hi' : 'en',
        ...(new_password.length >= 10 ? { password: new_password } : {}),
      });
      set_new_password('');
      set_status_msg(t('profile.saved', { defaultValue: 'Profile updated.' }));
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Failed to update profile.');
    }
  }

  async function handle_send_delete_otp() {
    if (!user) return;
    set_error_msg(null);
    try {
      await request_otp(user.phone);
      set_otp_sent(true);
      set_status_msg(
        t('profile.delete_otp_sent', { defaultValue: 'OTP sent to confirm account deletion.' }),
      );
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Failed to send OTP.');
    }
  }

  async function handle_delete_account() {
    set_error_msg(null);
    try {
      await delete_me(delete_otp.trim());
      await sign_out();
      router.replace('/(auth)/phone');
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Account deletion failed.');
    }
  }

  async function handle_sign_out() {
    try {
      await logout_current_session();
    } catch {
      // Proceed to clear local session regardless.
    }
    await sign_out();
    router.replace('/(auth)/phone');
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>{t('profile.title', { defaultValue: 'Profile & Settings' })}</Text>
      {user ? <Text style={styles.muted}>{user.phone}</Text> : null}

      <Text style={styles.label}>{t('auth.full_name', { defaultValue: 'Full name' })}</Text>
      <TextInput value={full_name} onChangeText={set_full_name} style={styles.input} />

      <Text style={styles.label}>
        {t('profile.new_password', { defaultValue: 'Set password (min 10 chars)' })}
      </Text>
      <TextInput
        value={new_password}
        onChangeText={set_new_password}
        secureTextEntry
        placeholder="••••••••••"
        style={styles.input}
      />

      <Pressable
        accessibilityRole="button"
        onPress={() => void handle_save_profile()}
        style={styles.primary_btn}
      >
        <Text style={styles.primary_btn_text}>
          {t('common.save', { defaultValue: 'Save changes' })}
        </Text>
      </Pressable>

      <Text style={styles.section_title}>
        {t('profile.workspaces', { defaultValue: 'Switch workspace' })}
      </Text>
      {memberships.length === 0 ? (
        <Text style={styles.muted}>
          {t('profile.no_workspaces', { defaultValue: 'No active memberships yet.' })}
        </Text>
      ) : (
        memberships.map((m) => (
          <Pressable
            key={m.id}
            accessibilityRole="button"
            onPress={() => void set_active_membership(m.id)}
            style={[styles.card, active_membership_id === m.id && styles.card_active]}
          >
            <Text style={styles.card_title}>{m.business_name ?? m.business_id}</Text>
            <Text style={styles.muted}>{`${m.role} · ${m.status}`}</Text>
          </Pressable>
        ))
      )}

      <Text style={styles.section_title}>
        {t('profile.danger_zone', { defaultValue: 'Delete account' })}
      </Text>
      {!otp_sent ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void handle_send_delete_otp()}
          style={styles.danger_btn}
        >
          <Text style={styles.danger_text}>
            {t('profile.request_delete_otp', { defaultValue: 'Send OTP to delete account' })}
          </Text>
        </Pressable>
      ) : (
        <View style={{ gap: 8 }}>
          <TextInput
            value={delete_otp}
            onChangeText={(v) => set_delete_otp(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            placeholder="6-digit OTP"
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => void handle_delete_account()}
            style={styles.danger_btn}
          >
            <Text style={styles.danger_text}>
              {t('profile.confirm_delete', { defaultValue: 'Confirm account deletion' })}
            </Text>
          </Pressable>
        </View>
      )}

      {status_msg ? <Text style={styles.success}>{status_msg}</Text> : null}
      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}

      <Pressable
        accessibilityRole="button"
        onPress={() => void handle_sign_out()}
        style={styles.secondary_btn}
      >
        <Text style={styles.secondary_text}>
          {t('auth.sign_out', { defaultValue: 'Sign out' })}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, gap: 12, backgroundColor: '#ffffff' },
  title: { fontSize: 24, fontWeight: '700', color: '#111827' },
  section_title: { fontSize: 18, fontWeight: '700', color: '#111827', marginTop: 12 },
  label: { fontSize: 14, fontWeight: '600', color: '#374151' },
  muted: { fontSize: 13, color: '#6b7280' },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  card: {
    minHeight: 56,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    padding: 12,
    justifyContent: 'center',
  },
  card_active: { borderColor: '#ea580c', backgroundColor: '#fff7ed' },
  card_title: { fontSize: 15, fontWeight: '600', color: '#111827' },
  primary_btn: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary_btn_text: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  secondary_btn: {
    marginTop: 12,
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d1d5db',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondary_text: { color: '#111827', fontSize: 15, fontWeight: '600' },
  danger_btn: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#dc2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  danger_text: { color: '#dc2626', fontSize: 15, fontWeight: '600' },
  error: { color: '#b91c1c', fontSize: 14 },
  success: { color: '#15803d', fontSize: 14 },
});
