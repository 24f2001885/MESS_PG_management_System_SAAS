import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  create_meal_skips,
  delete_meal_skip,
  get_member_meals,
  type MemberMeal,
} from '../../src/api/meals';
import { ApiClientError } from '../../src/api/http';
import { use_session_store } from '../../src/store/session';

export default function MemberMealsScreen() {
  const { t } = useTranslation();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [meals, set_meals] = useState<MemberMeal[]>([]);
  const [loading, set_loading] = useState(true);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!active) {
      set_loading(false);
      return;
    }
    set_loading(true);
    set_error_msg(null);
    const now = new Date();
    const end = new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000);
    const from = now.toISOString().slice(0, 10);
    const to = end.toISOString().slice(0, 10);
    try {
      const data = await get_member_meals(active.id, { from, to });
      set_meals(data);
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Unable to load meal calendar.');
    } finally {
      set_loading(false);
    }
  }, [active]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handle_toggle_skip(meal: MemberMeal) {
    if (!active) return;
    set_error_msg(null);
    try {
      if (meal.skip_id) {
        await delete_meal_skip(active.id, meal.skip_id);
      } else {
        const res = await create_meal_skips(active.id, {
          dates: [meal.date],
          meal_types: [meal.meal_type],
        });
        const first_rejected = res.rejected[0];
        if (first_rejected) {
          set_error_msg(
            t(`errors.${first_rejected.code}`, {
              defaultValue: `Rejected: ${first_rejected.code}`,
            }),
          );
        }
      }
      await load();
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Action failed.');
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('meals.calendar', { defaultValue: 'Meal Calendar' })}</Text>
      {error_msg ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error_msg}
        </Text>
      ) : null}

      {loading ? (
        <Text style={styles.muted}>{t('common.loading', { defaultValue: 'Loading...' })}</Text>
      ) : meals.length === 0 ? (
        <Text style={styles.muted}>
          {t('meals.empty', { defaultValue: 'No meals available.' })}
        </Text>
      ) : (
        <FlatList
          data={meals}
          keyExtractor={(m) => `${m.date}-${m.meal_type}`}
          contentContainerStyle={{ gap: 10 }}
          renderItem={({ item }) => {
            const passed = Date.now() >= new Date(item.cutoff_at).getTime();
            return (
              <View style={styles.card}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text
                    style={styles.card_title}
                  >{`${item.date} · ${item.meal_type.toUpperCase()}`}</Text>
                  <Text style={styles.muted}>{item.items.join(', ') || 'Menu pending'}</Text>
                  {item.closed ? <Text style={styles.error}>Closed</Text> : null}
                </View>
                {!item.closed && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={passed}
                    onPress={() => void handle_toggle_skip(item)}
                    style={[
                      styles.action_btn,
                      item.skip_id ? styles.undo_btn : styles.skip_btn,
                      passed && styles.btn_disabled,
                    ]}
                  >
                    <Text style={styles.action_text}>
                      {passed ? 'Locked' : item.skip_id ? 'Undo' : 'Skip'}
                    </Text>
                  </Pressable>
                )}
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: 12, backgroundColor: '#ffffff' },
  title: { fontSize: 22, fontWeight: '700', color: '#111827' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    padding: 14,
  },
  card_title: { fontSize: 15, fontWeight: '700', color: '#111827' },
  muted: { fontSize: 13, color: '#6b7280' },
  error: { color: '#b91c1c', fontSize: 13 },
  action_btn: {
    minHeight: 48,
    minWidth: 76,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skip_btn: { backgroundColor: '#ea580c' },
  undo_btn: { backgroundColor: '#2563eb' },
  btn_disabled: { backgroundColor: '#9ca3af' },
  action_text: { color: '#ffffff', fontWeight: '700' },
});
