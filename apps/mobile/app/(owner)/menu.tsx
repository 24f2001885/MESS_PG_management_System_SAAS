import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { put_menu, type MealType } from '../../src/api/meals';
import { ApiClientError } from '../../src/api/http';
import { use_session_store } from '../../src/store/session';

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner'];

export default function MenuEditorScreen() {
  const { t } = useTranslation();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [menu_date, set_menu_date] = useState(new Date().toISOString().slice(0, 10));
  const [meal_type, set_meal_type] = useState<MealType>('lunch');
  const [items_text, set_items_text] = useState('');
  const [msg, set_msg] = useState<string | null>(null);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  async function handle_save() {
    if (!active?.business_id || !active?.property_id) return;
    set_msg(null);
    set_error_msg(null);
    const items = items_text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (items.length === 0) {
      set_error_msg('Enter at least one menu item (comma separated).');
      return;
    }
    try {
      await put_menu(active.business_id, active.property_id, {
        menu_date,
        meal_type,
        items,
      });
      set_msg(t('menu.saved', { defaultValue: 'Menu saved.' }));
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Failed to save menu.');
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>{t('menu.title', { defaultValue: 'Weekly Menu Editor' })}</Text>
      <TextInput
        value={menu_date}
        onChangeText={set_menu_date}
        placeholder="YYYY-MM-DD"
        style={styles.input}
      />
      <View style={styles.row}>
        {MEAL_TYPES.map((mt) => (
          <Pressable
            key={mt}
            accessibilityRole="button"
            onPress={() => set_meal_type(mt)}
            style={[styles.chip, meal_type === mt && styles.chip_active]}
          >
            <Text style={styles.chip_text}>{mt.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        value={items_text}
        onChangeText={set_items_text}
        placeholder="Dal, Rice, Roti, Paneer"
        multiline
        style={[styles.input, { minHeight: 96, paddingTop: 12, textAlignVertical: 'top' }]}
      />
      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}
      {msg ? <Text style={styles.success}>{msg}</Text> : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => void handle_save()}
        style={styles.primary_btn}
      >
        <Text style={styles.primary_btn_text}>
          {t('common.save', { defaultValue: 'Save menu' })}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, gap: 12, backgroundColor: '#ffffff' },
  title: { fontSize: 22, fontWeight: '700', color: '#111827' },
  row: { flexDirection: 'row', gap: 8 },
  chip: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip_active: { borderColor: '#ea580c', backgroundColor: '#fff7ed' },
  chip_text: { fontWeight: '600', fontSize: 13 },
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
  error: { color: '#b91c1c', fontSize: 14 },
  success: { color: '#15803d', fontSize: 14 },
});
