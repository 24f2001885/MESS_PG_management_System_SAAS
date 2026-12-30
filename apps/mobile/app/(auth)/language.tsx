import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { SupportedLocale } from '../../src/i18n';

export default function LanguageScreen() {
  const { i18n, t } = useTranslation();
  const router = useRouter();
  const [selected, set_selected] = useState<SupportedLocale>(i18n.language === 'hi' ? 'hi' : 'en');
  const [saving, set_saving] = useState(false);

  async function handle_select(lang: SupportedLocale) {
    set_selected(lang);
    set_saving(true);
    try {
      await i18n.changeLanguage(lang);
    } finally {
      set_saving(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        {t('auth.choose_language', { defaultValue: 'Choose language' })}
      </Text>
      <Text style={styles.subtitle}>
        {t('auth.language_hint', { defaultValue: 'You can change this anytime in Profile.' })}
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: selected === 'en' }}
        onPress={() => void handle_select('en')}
        style={[styles.option, selected === 'en' && styles.option_active]}
      >
        <Text style={styles.option_text}>English</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: selected === 'hi' }}
        onPress={() => void handle_select('hi')}
        style={[styles.option, selected === 'hi' && styles.option_active]}
      >
        <Text style={styles.option_text}>हिन्दी (Hindi)</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        disabled={saving}
        onPress={() => router.push('/(auth)/phone')}
        style={styles.primary_btn}
      >
        <Text style={styles.primary_btn_text}>
          {t('common.continue', { defaultValue: 'Continue' })}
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
    gap: 16,
    backgroundColor: '#ffffff',
  },
  title: { fontSize: 26, fontWeight: '700', color: '#111827' },
  subtitle: { fontSize: 15, color: '#4b5563', marginBottom: 8 },
  option: {
    minHeight: 56,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 12,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  option_active: { borderColor: '#ea580c', backgroundColor: '#fff7ed' },
  option_text: { fontSize: 16, fontWeight: '600', color: '#111827' },
  primary_btn: {
    marginTop: 12,
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary_btn_text: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});
