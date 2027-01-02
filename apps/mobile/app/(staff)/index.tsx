import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { use_session_store } from '../../src/store/session';

export default function StaffHomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];
  const perms = active?.permissions ?? [];

  const can_kitchen = perms.includes('kitchen:read');
  const can_delivery = perms.includes('delivery:write');
  const can_menu = perms.includes('menu:write');

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('staff.home_title', { defaultValue: 'Staff Workspace' })}</Text>

      {can_kitchen && (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(owner)/kitchen')}
          style={styles.card}
        >
          <Text style={styles.card_text}>Kitchen Counts</Text>
        </Pressable>
      )}
      {can_delivery && (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(owner)/delivery')}
          style={styles.card}
        >
          <Text style={styles.card_text}>Delivery Checklist</Text>
        </Pressable>
      )}
      {can_menu && (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(owner)/menu')}
          style={styles.card}
        >
          <Text style={styles.card_text}>Menu Editor</Text>
        </Pressable>
      )}

      {!can_kitchen && !can_delivery && !can_menu && (
        <Text style={styles.muted}>No operational permissions assigned yet.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 12, backgroundColor: '#ffffff' },
  title: { fontSize: 22, fontWeight: '700', color: '#111827' },
  card: {
    minHeight: 60,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    padding: 16,
    justifyContent: 'center',
  },
  card_text: { fontSize: 16, fontWeight: '700', color: '#111827' },
  muted: { fontSize: 14, color: '#6b7280' },
});
