import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { grant_consent, update_me } from '../../src/api/auth';
import { ApiClientError } from '../../src/api/http';

function is_under_18(dob: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return false;
  const birth = new Date(`${dob}T00:00:00Z`);
  if (Number.isNaN(birth.getTime())) return false;
  const now = new Date();
  const age = now.getUTCFullYear() - birth.getUTCFullYear();
  const m = now.getUTCMonth() - birth.getUTCMonth();
  const adjusted = m < 0 || (m === 0 && now.getUTCDate() < birth.getUTCDate()) ? age - 1 : age;
  return adjusted < 18;
}

export default function OnboardingScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const [full_name, set_full_name] = useState('');
  const [dob, set_dob] = useState('');
  const [privacy_accepted, set_privacy_accepted] = useState(false);
  const [guardian_phone, set_guardian_phone] = useState('');
  const [role_choice, set_role_choice] = useState<'owner' | 'member'>('owner');
  const [loading, set_loading] = useState(false);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  const minor = is_under_18(dob);

  async function handle_continue() {
    set_error_msg(null);
    if (full_name.trim().length < 2) {
      set_error_msg(t('auth.name_required', { defaultValue: 'Enter your full name.' }));
      return;
    }
    if (!privacy_accepted) {
      set_error_msg(
        t('auth.consent_required', {
          defaultValue: 'Please accept the privacy notice to continue.',
        }),
      );
      return;
    }
    if (minor && !/^\+91[6-9]\d{9}$/.test(guardian_phone.trim())) {
      set_error_msg(
        t('auth.guardian_required', {
          defaultValue: 'Guardian phone (+91XXXXXXXXXX) is required for users under 18.',
        }),
      );
      return;
    }

    set_loading(true);
    try {
      await update_me({
        full_name: full_name.trim(),
        language: i18n.language === 'hi' ? 'hi' : 'en',
      });
      await grant_consent({
        purpose: 'core_service',
        notice_version: '1.0',
        ...(minor ? { guardian_phone: guardian_phone.trim() } : {}),
      });
      if (role_choice === 'owner') {
        router.replace('/(owner)/setup');
      } else {
        router.replace('/');
      }
    } catch (err: unknown) {
      set_error_msg(
        err instanceof ApiClientError
          ? t(`errors.${err.code}`, { defaultValue: err.message })
          : t('errors.NETWORK_ERROR', { defaultValue: 'Could not save profile.' }),
      );
    } finally {
      set_loading(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>
        {t('auth.onboarding_title', { defaultValue: 'Complete your profile' })}
      </Text>

      <Text style={styles.label}>{t('auth.full_name', { defaultValue: 'Full name' })}</Text>
      <TextInput
        value={full_name}
        onChangeText={set_full_name}
        placeholder="e.g. Ankit Sharma"
        style={styles.input}
      />

      <Text style={styles.label}>
        {t('auth.dob', { defaultValue: 'Date of birth (YYYY-MM-DD)' })}
      </Text>
      <TextInput value={dob} onChangeText={set_dob} placeholder="2002-05-14" style={styles.input} />

      {minor && (
        <>
          <Text style={styles.label}>
            {t('auth.guardian_phone', { defaultValue: 'Guardian phone (+91XXXXXXXXXX)' })}
          </Text>
          <TextInput
            value={guardian_phone}
            onChangeText={set_guardian_phone}
            keyboardType="phone-pad"
            placeholder="+919876543210"
            style={styles.input}
          />
        </>
      )}

      <View style={styles.consent_row}>
        <Switch value={privacy_accepted} onValueChange={set_privacy_accepted} />
        <Text style={styles.consent_text}>
          {t('auth.privacy_consent', {
            defaultValue: 'I agree to the MessMate privacy notice and data processing terms.',
          })}
        </Text>
      </View>

      <Text style={styles.label}>
        {t('auth.role_choice', { defaultValue: 'How will you use MessMate?' })}
      </Text>
      <View style={styles.role_row}>
        <Pressable
          accessibilityRole="button"
          onPress={() => set_role_choice('owner')}
          style={[styles.role_btn, role_choice === 'owner' && styles.role_btn_active]}
        >
          <Text style={styles.role_text}>
            {t('auth.role_owner', { defaultValue: 'Run a mess/PG' })}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => set_role_choice('member')}
          style={[styles.role_btn, role_choice === 'member' && styles.role_btn_active]}
        >
          <Text style={styles.role_text}>
            {t('auth.role_member', { defaultValue: 'Join as member' })}
          </Text>
        </Pressable>
      </View>

      {error_msg && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error_msg}
        </Text>
      )}

      <Pressable
        accessibilityRole="button"
        disabled={loading}
        onPress={() => void handle_continue()}
        style={styles.primary_btn}
      >
        <Text style={styles.primary_btn_text}>
          {loading
            ? t('common.loading', { defaultValue: 'Saving...' })
            : t('common.continue', { defaultValue: 'Continue' })}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, gap: 12, backgroundColor: '#ffffff' },
  title: { fontSize: 24, fontWeight: '700', color: '#111827', marginBottom: 4 },
  label: { fontSize: 14, fontWeight: '600', color: '#374151' },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  consent_row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  consent_text: { flex: 1, fontSize: 13, color: '#374151' },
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
  role_btn_active: { borderColor: '#ea580c', backgroundColor: '#fff7ed' },
  role_text: { fontSize: 14, fontWeight: '600', color: '#111827' },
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
});
