import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { create_password_session, get_me, request_otp } from '../../src/api/auth';
import { ApiClientError } from '../../src/api/http';
import { use_session_store } from '../../src/store/session';

const INDIAN_PHONE_RE = /^\+91[6-9]\d{9}$/;

function normalize_phone(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return input.trim();
}

export default function PhoneScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ invite_membership_id?: string }>();
  const sign_in = use_session_store((s) => s.sign_in);

  const [mode, set_mode] = useState<'otp' | 'password'>('otp');
  const [phone, set_phone] = useState('');
  const [password, set_password] = useState('');
  const [loading, set_loading] = useState(false);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  async function handle_submit() {
    set_error_msg(null);
    const normalized = normalize_phone(phone);
    if (!INDIAN_PHONE_RE.test(normalized)) {
      set_error_msg(
        t('auth.invalid_phone', { defaultValue: 'Enter a valid 10-digit Indian mobile number.' }),
      );
      return;
    }

    set_loading(true);
    try {
      if (mode === 'otp') {
        await request_otp(normalized);
        router.push({
          pathname: '/(auth)/otp',
          params: {
            phone: normalized,
            ...(params.invite_membership_id
              ? { invite_membership_id: params.invite_membership_id }
              : {}),
          },
        });
      } else {
        if (password.length < 10) {
          set_error_msg(
            t('auth.invalid_password', {
              defaultValue: 'Password must be at least 10 characters.',
            }),
          );
          return;
        }
        const session = await create_password_session({ phone: normalized, password });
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
      }
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        set_error_msg(t(`errors.${err.code}`, { defaultValue: err.message }));
      } else {
        set_error_msg(
          t('errors.NETWORK_ERROR', { defaultValue: 'Unable to connect. Please try again.' }),
        );
      }
    } finally {
      set_loading(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        {mode === 'otp'
          ? t('auth.sign_in_otp', { defaultValue: 'Sign in with mobile' })
          : t('auth.sign_in_password', { defaultValue: 'Sign in with password' })}
      </Text>

      <Text style={styles.label}>{t('auth.phone_label', { defaultValue: 'Mobile number' })}</Text>
      <TextInput
        value={phone}
        onChangeText={set_phone}
        keyboardType="phone-pad"
        autoComplete="tel"
        placeholder="+91 98765 43210"
        accessibilityLabel="Mobile number"
        style={styles.input}
      />

      {mode === 'password' && (
        <>
          <Text style={styles.label}>{t('auth.password_label', { defaultValue: 'Password' })}</Text>
          <TextInput
            value={password}
            onChangeText={set_password}
            secureTextEntry
            placeholder="••••••••••"
            accessibilityLabel="Password"
            style={styles.input}
          />
        </>
      )}

      {error_msg && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error_msg}
        </Text>
      )}

      <Pressable
        accessibilityRole="button"
        disabled={loading}
        onPress={() => void handle_submit()}
        style={styles.primary_btn}
      >
        <Text style={styles.primary_btn_text}>
          {loading
            ? t('common.loading', { defaultValue: 'Loading...' })
            : mode === 'otp'
              ? t('auth.send_otp', { defaultValue: 'Send OTP' })
              : t('auth.sign_in', { defaultValue: 'Sign in' })}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() => {
          set_mode(mode === 'otp' ? 'password' : 'otp');
          set_error_msg(null);
        }}
        style={styles.link_btn}
      >
        <Text style={styles.link_text}>
          {mode === 'otp'
            ? t('auth.use_password', { defaultValue: 'Use password instead' })
            : t('auth.use_otp', { defaultValue: 'Use OTP instead' })}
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
  title: { fontSize: 24, fontWeight: '700', color: '#111827', marginBottom: 8 },
  label: { fontSize: 14, fontWeight: '600', color: '#374151' },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 16,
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
});
