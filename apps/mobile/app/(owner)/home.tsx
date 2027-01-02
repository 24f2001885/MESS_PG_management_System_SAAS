import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

const OWNER_LINKS: Array<{ label: string; route: string }> = [
  { label: 'Kitchen Counts', route: '/(owner)/kitchen' },
  { label: 'Delivery Checklist', route: '/(owner)/delivery' },
  { label: 'Weekly Menu', route: '/(owner)/menu' },
  { label: 'Meal Plans', route: '/(owner)/meal-plans' },
  { label: 'Cutoffs & Closures', route: '/(owner)/cutoffs' },
  { label: 'Members & Invites', route: '/(owner)/members' },
  { label: 'Tickets Inbox', route: '/(owner)/tickets' },
  { label: 'Post Notice', route: '/(owner)/notices' },
];

export default function OwnerHomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>{t('owner.home_title', { defaultValue: 'Today Dashboard' })}</Text>
      <Text style={styles.muted}>
        {t('owner.home_subtitle', {
          defaultValue: 'Manage meals, deliveries, members, and tickets.',
        })}
      </Text>

      <View style={styles.grid}>
        {OWNER_LINKS.map((item) => (
          <Pressable
            key={item.route}
            accessibilityRole="button"
            onPress={() => router.push(item.route as never)}
            style={styles.card}
          >
            <Text style={styles.card_text}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 20, gap: 14, backgroundColor: '#ffffff' },
  title: { fontSize: 24, fontWeight: '700', color: '#111827' },
  muted: { fontSize: 14, color: '#6b7280' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: {
    width: '48%',
    minHeight: 72,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    padding: 14,
    justifyContent: 'center',
  },
  card_text: { fontSize: 15, fontWeight: '700', color: '#111827' },
});
