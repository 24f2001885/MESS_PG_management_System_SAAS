import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { get_me, request_otp, verify_otp_session } from '../../src/api/auth';
import { ApiClientError } from '../../src/api/http';
import { use_session_store } from '../../src/store/session';

export default function OtpScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ phone?: string; invite_membership_id?: string }>();
  const sign_in = use_session_store((s) => s.sign_in);

  const phone = params.phone ?? '';
  const [code, set_code] = useState('');
  const [cooldown, set_cooldown] = useState(30);
  const [loading, set_loading] = useState(false);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => set_cooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handle_verify() {
    set_error_msg(null);
    if (!/^\d{6}$/.test(code.trim())) {
      set_error_msg(t('auth.invalid_otp', { defaultValue: 'Enter the 6-digit OTP code.' }));
      return;
    }

    set_loading(true);
    try {
      const session = await verify_otp_session({
        phone,
        code: code.trim(),
        device_name: 'MessMate Mobile',
      });
      await sign_in(session);
      const me = await get_me();
      await sign_in({ ...session, user: me.user, memberships: me.memberships });

      if (params.invite_membership_id) {
        router.replace(`/(auth)/invite/${params.invite_membership_id}`);
      } else if (!me.user.full_name) {
        router.replace('/(auth)/onboarding');
      } else {
        router.replace('/');
      }
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        set_error_msg(t(`errors.${err.code}`, { defaultValue: err.message }));
      } else {
        set_error_msg(
          t('errors.NETWORK_ERROR', { defaultValue: 'Verification failed. Try again.' }),
        );
      }
    } finally {
      set_loading(false);
    }
  }

  async function handle_resend() {
    if (cooldown > 0 || !phone) return;
    set_error_msg(null);
    try {
      await request_otp(phone);
      set_cooldown(30);
    } catch (err: unknown) {
      set_error_msg(
        err instanceof ApiClientError
          ? t(`errors.${err.code}`, { defaultValue: err.message })
          : t('errors.NETWORK_ERROR', { defaultValue: 'Could not resend OTP.' }),
      );
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        {t('auth.verify_otp', { defaultValue: 'Enter 6-digit OTP' })}
      </Text>
      <Text style={styles.subtitle}>{phone}</Text>

      <TextInput
        value={code}
        onChangeText={(val) => set_code(val.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        maxLength={6}
        placeholder="000000"
        accessibilityLabel="OTP code"
        style={styles.input}
      />

      {error_msg && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error_msg}
        </Text>
      )}

      <Pressable
        accessibilityRole="button"
        disabled={loading}
        onPress={() => void handle_verify()}
        style={styles.primary_btn}
      >
        <Text style={styles.primary_btn_text}>
          {loading
            ? t('common.loading', { defaultValue: 'Verifying...' })
            : t('auth.verify', { defaultValue: 'Verify & Continue' })}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        disabled={cooldown > 0}
        onPress={() => void handle_resend()}
        style={styles.link_btn}
      >
        <Text style={[styles.link_text, cooldown > 0 && styles.link_disabled]}>
          {cooldown > 0
            ? t('auth.resend_in', { defaultValue: `Resend OTP in ${cooldown}s`, seconds: cooldown })
            : t('auth.resend_otp', { defaultValue: 'Resend OTP' })}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#ffffff',
  },
  title: { fontSize: 24, fontWeight: '700', color: '#111827' },
  subtitle: { fontSize: 15, color: '#4b5563', marginBottom: 8 },
  input: {
    minHeight: 56,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 22,
    letterSpacing: 6,
    textAlign: 'center',
  },
  error: { color: '#b91c1c', fontSize: 14 },
  primary_btn: {
    marginTop: 8,
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary_btn_text: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  link_btn: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  link_text: { color: '#ea580c', fontSize: 15, fontWeight: '600' },
  link_disabled: { color: '#9ca3af' },
});
