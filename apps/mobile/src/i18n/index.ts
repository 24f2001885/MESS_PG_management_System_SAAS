import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getLocales } from 'expo-localization';
import en_locale from '@messmate/shared/locales/en.json';
import hi_locale from '@messmate/shared/locales/hi.json';

export type SupportedLocale = 'en' | 'hi';

export const LOCALE_RESOURCES = {
  en: { translation: en_locale },
  hi: { translation: hi_locale },
} as const;

export function detect_initial_locale(): SupportedLocale {
  const device_locales = getLocales();
  const primary_code = device_locales[0]?.languageCode?.toLowerCase();
  return primary_code === 'hi' ? 'hi' : 'en';
}

export function init_i18n(): typeof i18n {
  if (!i18n.isInitialized) {
    void i18n.use(initReactI18next).init({
      compatibilityJSON: 'v4',
      resources: LOCALE_RESOURCES,
      lng: detect_initial_locale(),
      fallbackLng: 'en',
      interpolation: {
        escapeValue: false,
      },
    });
  }
  return i18n;
}

init_i18n();

export default i18n;
