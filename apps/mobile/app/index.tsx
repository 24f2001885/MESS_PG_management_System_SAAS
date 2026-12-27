import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  FONT_SIZE,
  RADIUS,
  SPACING,
  TOUCH_TARGET,
  get_color_palette,
} from '@messmate/shared/design-tokens/tokens';
import { get_health } from '@/api/client';

export default function HealthScreen() {
  const { t, i18n } = useTranslation();
  const color_scheme = useColorScheme();
  const palette = get_color_palette(color_scheme === 'dark' ? 'dark' : 'light');

  const health_query = useQuery({
    queryKey: ['api-health'],
    queryFn: get_health,
  });

  const handle_retry = (): void => {
    void health_query.refetch();
  };

  const handle_toggle_language = (): void => {
    const next_locale = i18n.language === 'hi' ? 'en' : 'hi';
    void i18n.changeLanguage(next_locale);
  };

  const is_loading = health_query.isPending || health_query.isFetching;
  const ok_result = !is_loading && health_query.data?.ok === true ? health_query.data : null;
  const error_result =
    !is_loading && health_query.data && !health_query.data.ok ? health_query.data : null;

  return (
    <SafeAreaView style={[STYLES.container, { backgroundColor: palette.background }]}>
      <View style={STYLES.header_row}>
        <Text style={[STYLES.title, { color: palette.primary }]} accessibilityRole="header">
          {t('app_name')}
        </Text>
        <Pressable
          onPress={handle_toggle_language}
          accessibilityRole="button"
          accessibilityLabel={t('language.switch_label')}
          style={[
            STYLES.language_button,
            {
              borderColor: palette.border,
              backgroundColor: palette.surface,
            },
          ]}
        >
          <Text style={[STYLES.language_button_text, { color: palette.text }]}>
            {i18n.language === 'hi' ? t('language.english') : t('language.hindi')}
          </Text>
        </Pressable>
      </View>

      <Text style={[STYLES.tagline, { color: palette.muted_text }]}>{t('app_tagline')}</Text>

      <View
        style={[
          STYLES.card,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
          },
        ]}
      >
        <Text style={[STYLES.card_title, { color: palette.text }]}>{t('health.title')}</Text>

        {is_loading ? (
          <View style={STYLES.state_row} testID="health-loading">
            <ActivityIndicator size="small" color={palette.primary} />
            <Text style={[STYLES.body_text, { color: palette.muted_text }]}>
              {t('health.loading')}
            </Text>
          </View>
        ) : null}

        {ok_result ? (
          <View style={STYLES.state_stack} testID="health-ok">
            <Text style={[STYLES.status_text, { color: palette.success }]}>
              {t('health.ok')} ({t('health.status_ok')})
            </Text>
            <Text style={[STYLES.secondary_text, { color: palette.muted_text }]}>
              {t('health.database_label')}: {ok_result.data.database} ·{' '}
              {t('health.cache_label')}: {ok_result.data.cache}
            </Text>
          </View>
        ) : null}

        {error_result ? (
          <View style={STYLES.state_stack} testID="health-error">
            <Text style={[STYLES.status_text, { color: palette.error }]}>
              {t('health.error')}
            </Text>
            <Text style={[STYLES.secondary_text, { color: palette.muted_text }]}>
              {error_result.code}: {error_result.message}
            </Text>
            <Pressable
              onPress={handle_retry}
              accessibilityRole="button"
              accessibilityLabel={t('health.retry_a11y')}
              style={[STYLES.retry_button, { backgroundColor: palette.primary }]}
              testID="health-retry-button"
            >
              <Text style={[STYLES.retry_button_text, { color: palette.surface }]}>
                {t('health.retry')}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const STYLES = StyleSheet.create({
  container: {
    flex: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  header_row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  title: {
    fontSize: FONT_SIZE.h1,
    fontWeight: '700',
  },
  tagline: {
    fontSize: FONT_SIZE.secondary,
    lineHeight: 20,
  },
  language_button: {
    minHeight: TOUCH_TARGET.min_size,
    minWidth: TOUCH_TARGET.min_size,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.control,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  language_button_text: {
    fontSize: FONT_SIZE.secondary,
    fontWeight: '600',
  },
  card: {
    borderRadius: RADIUS.card,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
    marginTop: SPACING.sm,
  },
  card_title: {
    fontSize: FONT_SIZE.h2,
    fontWeight: '600',
  },
  state_row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  state_stack: {
    gap: SPACING.sm,
  },
  status_text: {
    fontSize: FONT_SIZE.body,
    fontWeight: '600',
  },
  body_text: {
    fontSize: FONT_SIZE.body,
  },
  secondary_text: {
    fontSize: FONT_SIZE.secondary,
  },
  retry_button: {
    minHeight: TOUCH_TARGET.min_size,
    minWidth: TOUCH_TARGET.min_size,
    borderRadius: RADIUS.control,
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginTop: SPACING.xs,
  },
  retry_button_text: {
    fontSize: FONT_SIZE.body,
    fontWeight: '600',
  },
});
