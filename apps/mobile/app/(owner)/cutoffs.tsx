import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { create_meal_closure, put_meal_cutoffs, type MealType } from '../../src/api/meals';
import { ApiClientError } from '../../src/api/http';
import { use_session_store } from '../../src/store/session';

export default function CutoffsScreen() {
  const { t } = useTranslation();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [cutoff_time, set_cutoff_time] = useState('09:00');
  const [previous_day, set_previous_day] = useState(false);
  const [closure_date, set_closure_date] = useState(new Date().toISOString().slice(0, 10));
  const [closure_meal, set_closure_meal] = useState<MealType>('dinner');
  const [msg, set_msg] = useState<string | null>(null);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  async function handle_save_cutoffs() {
    if (!active?.business_id || !active?.property_id) return;
    set_msg(null);
    set_error_msg(null);
    const day_offset = previous_day ? -1 : 0;
    try {
      await put_meal_cutoffs(active.business_id, active.property_id, [
        { meal_type: 'breakfast', cutoff_time, day_offset },
        { meal_type: 'lunch', cutoff_time, day_offset },
        { meal_type: 'dinner', cutoff_time, day_offset },
      ]);
      set_msg('Cutoffs saved.');
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Failed to save cutoffs.');
    }
  }

  async function handle_close_meal() {
    if (!active?.business_id || !active?.property_id) return;
    set_msg(null);
    set_error_msg(null);
    try {
      await create_meal_closure(active.business_id, {
        property_id: active.property_id,
        closed_on: closure_date,
        meal_type: closure_meal,
        reason: 'Owner closed meal',
      });
      set_msg('Meal closed.');
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Failed to close meal.');
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>
        {t('cutoffs.title', { defaultValue: 'Meal Cutoffs & Closures' })}
      </Text>
      <TextInput
        value={cutoff_time}
        onChangeText={set_cutoff_time}
        placeholder="HH:mm (IST)"
        style={styles.input}
      />
      <View style={styles.switch_row}>
        <Text style={styles.label}>Previous day cutoff (day_offset = -1)</Text>
        <Switch value={previous_day} onValueChange={set_previous_day} />
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => void handle_save_cutoffs()}
        style={styles.primary_btn}
      >
        <Text style={styles.primary_btn_text}>Save cutoffs</Text>
      </Pressable>

      <Text style={styles.section_title}>Close a meal</Text>
      <TextInput
        value={closure_date}
        onChangeText={set_closure_date}
        placeholder="YYYY-MM-DD"
        style={styles.input}
      />
      <View style={styles.row}>
        {(['breakfast', 'lunch', 'dinner'] as MealType[]).map((mt) => (
          <Pressable
            key={mt}
            accessibilityRole="button"
            onPress={() => set_closure_meal(mt)}
            style={[styles.chip, closure_meal === mt && styles.chip_active]}
          >
            <Text style={styles.chip_text}>{mt.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => void handle_close_meal()}
        style={styles.danger_btn}
      >
        <Text style={styles.danger_text}>Confirm meal closure</Text>
      </Pressable>

      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}
      {msg ? <Text style={styles.success}>{msg}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, gap: 12, backgroundColor: '#ffffff' },
  title: { fontSize: 22, fontWeight: '700', color: '#111827' },
  section_title: { fontSize: 18, fontWeight: '700', color: '#111827', marginTop: 12 },
  label: { fontSize: 14, color: '#374151', flex: 1 },
  switch_row: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  row: { flexDirection: 'row', gap: 8 },
  chip: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip_active: { borderColor: '#ea580c', backgroundColor: '#fff7ed' },
  chip_text: { fontSize: 12, fontWeight: '600' },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  primary_btn: {
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary_btn_text: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  danger_btn: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#dc2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  danger_text: { color: '#dc2626', fontWeight: '700' },
  error: { color: '#b91c1c', fontSize: 14 },
  success: { color: '#15803d', fontSize: 14 },
});
