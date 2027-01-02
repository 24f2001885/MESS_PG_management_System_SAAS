import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { create_meal_skips, get_member_meals, type MemberMeal } from '../../src/api/meals';
import { list_notices, type Notice } from '../../src/api/support';
import { ApiClientError } from '../../src/api/http';
import { use_session_store } from '../../src/store/session';

function today_iso_ist(): string {
  const now = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

export default function MemberHomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [meals, set_meals] = useState<MemberMeal[]>([]);
  const [notices, set_notices] = useState<Notice[]>([]);
  const [loading, set_loading] = useState(true);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!active) {
      set_loading(false);
      return;
    }
    set_loading(true);
    set_error_msg(null);
    const today = today_iso_ist();
    try {
      const [meal_data, notice_data] = await Promise.all([
        get_member_meals(active.id, { from: today, to: today }),
        list_notices(active.business_id, active.property_id ?? undefined),
      ]);
      set_meals(meal_data);
      set_notices(notice_data.slice(0, 3));
    } catch (err: unknown) {
      set_error_msg(
        err instanceof ApiClientError ? err.message : 'Unable to load today dashboard.',
      );
    } finally {
      set_loading(false);
    }
  }, [active]);

  useEffect(() => {
    void load();
  }, [load]);

  const next_meal = meals.find((m) => !m.closed) ?? meals[0] ?? null;
  const cutoff_passed = next_meal ? Date.now() >= new Date(next_meal.cutoff_at).getTime() : true;

  async function handle_quick_skip() {
    if (!active || !next_meal || cutoff_passed) return;
    try {
      const res = await create_meal_skips(active.id, {
        dates: [next_meal.date],
        meal_types: [next_meal.meal_type],
      });
      const first_rejected = res.rejected[0];
      if (first_rejected) {
        set_error_msg(`Skip rejected: ${first_rejected.code}`);
      }
      await load();
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Could not skip meal.');
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>{t('member.home_title', { defaultValue: "Today's Meals" })}</Text>

      {error_msg ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error_msg}
        </Text>
      ) : null}

      {loading ? (
        <Text style={styles.muted}>{t('common.loading', { defaultValue: 'Loading...' })}</Text>
      ) : next_meal ? (
        <View style={styles.card}>
          <Text style={styles.card_title}>{next_meal.meal_type.toUpperCase()}</Text>
          <Text style={styles.body}>{next_meal.items.join(', ') || 'Menu not updated yet'}</Text>
          <Text style={styles.muted}>
            {next_meal.closed
              ? t('meals.closed', { defaultValue: 'Closed today' })
              : `Cutoff: ${new Date(next_meal.cutoff_at).toLocaleTimeString()}`}
          </Text>
          {!next_meal.closed && !next_meal.skip_id && (
            <Pressable
              accessibilityRole="button"
              disabled={cutoff_passed}
              onPress={() => void handle_quick_skip()}
              style={[styles.primary_btn, cutoff_passed && styles.btn_disabled]}
            >
              <Text style={styles.primary_btn_text}>
                {cutoff_passed
                  ? t('meals.cutoff_passed', { defaultValue: 'Cutoff passed' })
                  : t('meals.skip_meal', { defaultValue: 'Skip this meal' })}
              </Text>
            </Pressable>
          )}
        </View>
      ) : (
        <Text style={styles.muted}>
          {t('meals.empty', { defaultValue: 'No meals scheduled for today.' })}
        </Text>
      )}

      <View style={styles.nav_grid}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(member)/meals')}
          style={styles.nav_btn}
        >
          <Text style={styles.nav_text}>
            {t('meals.calendar', { defaultValue: 'Meal Calendar' })}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(member)/extra-order')}
          style={styles.nav_btn}
        >
          <Text style={styles.nav_text}>
            {t('meals.extra_order', { defaultValue: 'Extra Order' })}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(member)/tickets')}
          style={styles.nav_btn}
        >
          <Text style={styles.nav_text}>{t('tickets.title', { defaultValue: 'Tickets' })}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(member)/notices')}
          style={styles.nav_btn}
        >
          <Text style={styles.nav_text}>{t('notices.title', { defaultValue: 'Notices' })}</Text>
        </Pressable>
      </View>

      <Text style={styles.section_title}>
        {t('notices.recent', { defaultValue: 'Recent Notices' })}
      </Text>
      {notices.length === 0 ? (
        <Text style={styles.muted}>
          {t('notices.empty', { defaultValue: 'No notices posted.' })}
        </Text>
      ) : (
        notices.map((n) => (
          <View key={n.id} style={styles.notice_card}>
            <Text style={styles.card_title}>{n.title}</Text>
            <Text style={styles.body}>{n.body}</Text>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 20, gap: 14, backgroundColor: '#ffffff' },
  title: { fontSize: 24, fontWeight: '700', color: '#111827' },
  section_title: { fontSize: 18, fontWeight: '700', color: '#111827', marginTop: 8 },
  card: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 12, padding: 16, gap: 8 },
  notice_card: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 12, padding: 12, gap: 4 },
  card_title: { fontSize: 16, fontWeight: '700', color: '#111827' },
  body: { fontSize: 14, color: '#374151' },
  muted: { fontSize: 13, color: '#6b7280' },
  error: { color: '#b91c1c', fontSize: 14 },
  primary_btn: {
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btn_disabled: { backgroundColor: '#9ca3af' },
  primary_btn_text: { color: '#ffffff', fontWeight: '700' },
  nav_grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  nav_btn: {
    width: '48%',
    minHeight: 52,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#d1d5db',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nav_text: { fontSize: 14, fontWeight: '600', color: '#111827' },
});
