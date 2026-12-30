import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { accept_invite } from '../../../src/api/business';
import { ApiClientError } from '../../../src/api/http';
import { use_session_store } from '../../../src/store/session';

export default function AcceptInviteScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { membership_id } = useLocalSearchParams<{ membership_id: string }>();
  const user = use_session_store((s) => s.user);

  const [loading, set_loading] = useState(false);
  const [error_msg, set_error_msg] = useState<string | null>(null);
  const [accepted, set_accepted] = useState(false);

  if (!user) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>
          {t('invite.sign_in_first', { defaultValue: 'Sign in to accept invite' })}
        </Text>
        <Text style={styles.subtitle}>
          {t('invite.sign_in_hint', {
            defaultValue: 'Your invite link will be preserved after sign-in.',
          })}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.push({
              pathname: '/(auth)/phone',
              params: { invite_membership_id: membership_id },
            })
          }
          style={styles.primary_btn}
        >
          <Text style={styles.primary_btn_text}>
            {t('auth.sign_in', { defaultValue: 'Sign in' })}
          </Text>
        </Pressable>
      </View>
    );
  }

  async function handle_accept() {
    if (!membership_id) return;
    set_loading(true);
    set_error_msg(null);
    try {
      await accept_invite(membership_id);
      set_accepted(true);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        if (err.status === 409) {
          set_error_msg(
            t('invite.already_accepted', {
              defaultValue: 'This invite has already been accepted.',
            }),
          );
        } else if (err.status === 403 || err.status === 404) {
          set_error_msg(
            t('invite.wrong_phone', {
              defaultValue: 'This invite belongs to a different phone number.',
            }),
          );
        } else {
          set_error_msg(err.message);
        }
      } else {
        set_error_msg(t('errors.NETWORK_ERROR', { defaultValue: 'Could not accept invite.' }));
      }
    } finally {
      set_loading(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('invite.title', { defaultValue: 'Accept invitation' })}</Text>
      <Text style={styles.subtitle}>
        {t('invite.signed_in_as', {
          defaultValue: `Signed in as ${user.phone}`,
          phone: user.phone,
        })}
      </Text>

      {accepted ? (
        <>
          <Text style={styles.success}>
            {t('invite.accepted', { defaultValue: 'Invite accepted! You are now active.' })}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace('/')}
            style={styles.primary_btn}
          >
            <Text style={styles.primary_btn_text}>
              {t('common.continue', { defaultValue: 'Go to workspace' })}
            </Text>
          </Pressable>
        </>
      ) : (
        <>
          {error_msg && (
            <Text accessibilityRole="alert" style={styles.error}>
              {error_msg}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            disabled={loading}
            onPress={() => void handle_accept()}
            style={styles.primary_btn}
          >
            <Text style={styles.primary_btn_text}>
              {loading
                ? t('common.loading', { defaultValue: 'Accepting...' })
                : t('invite.accept_cta', { defaultValue: 'Accept invite' })}
            </Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    gap: 14,
    backgroundColor: '#ffffff',
  },
  title: { fontSize: 24, fontWeight: '700', color: '#111827' },
  subtitle: { fontSize: 15, color: '#4b5563' },
  error: { color: '#b91c1c', fontSize: 14 },
  success: { color: '#15803d', fontSize: 15, fontWeight: '600' },
  primary_btn: {
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary_btn_text: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});
