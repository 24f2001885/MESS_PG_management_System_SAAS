import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  create_business,
  create_property,
  update_business,
  type BusinessKind,
} from '../../src/api/business';
import { ApiClientError } from '../../src/api/http';

const BUSINESS_KINDS: BusinessKind[] = ['mess', 'pg', 'hostel', 'tiffin'];

export default function OwnerSetupScreen() {
  const { t } = useTranslation();
  const router = useRouter();

  const [step, set_step] = useState<1 | 2 | 3>(1);
  const [business_id, set_business_id] = useState<string | null>(null);
  const [name, set_name] = useState('');
  const [kind, set_kind] = useState<BusinessKind>('mess');

  const [prop_name, set_prop_name] = useState('');
  const [address, set_address] = useState('');
  const [city, set_city] = useState('');
  const [state_name, set_state_name] = useState('');
  const [pincode, set_pincode] = useState('');
  const [upi_id, set_upi_id] = useState('');

  const [loading, set_loading] = useState(false);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  async function handle_create_business() {
    set_error_msg(null);
    if (name.trim().length < 2) {
      set_error_msg(t('setup.name_required', { defaultValue: 'Enter your business name.' }));
      return;
    }
    set_loading(true);
    try {
      const biz = await create_business({ name: name.trim(), kind });
      set_business_id(biz.id);
      set_prop_name(biz.name);
      set_step(2);
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Failed to create business.');
    } finally {
      set_loading(false);
    }
  }

  async function handle_create_property() {
    if (!business_id) return;
    set_error_msg(null);
    if (!/^\d{6}$/.test(pincode.trim())) {
      set_error_msg(t('setup.invalid_pincode', { defaultValue: 'Enter a valid 6-digit pincode.' }));
      return;
    }
    set_loading(true);
    try {
      // Location permission is optional; null coordinates are accepted when denied.
      await create_property(business_id, {
        name: prop_name.trim() || name.trim(),
        address: address.trim(),
        city: city.trim(),
        state: state_name.trim(),
        pincode: pincode.trim(),
        latitude: null,
        longitude: null,
      });
      set_step(3);
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Failed to add property.');
    } finally {
      set_loading(false);
    }
  }

  async function handle_finish_upi(skip: boolean) {
    if (!business_id) return;
    set_error_msg(null);
    if (!skip && upi_id.trim()) {
      set_loading(true);
      try {
        await update_business(business_id, { upi_id: upi_id.trim() });
      } catch (err: unknown) {
        set_error_msg(err instanceof ApiClientError ? err.message : 'Invalid UPI ID.');
        set_loading(false);
        return;
      } finally {
        set_loading(false);
      }
    }
    router.replace('/(owner)/members');
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>
        {t('setup.title', { defaultValue: 'Set up your Mess / PG' })}
      </Text>
      <Text style={styles.muted}>{`Step ${step} of 3`}</Text>

      {step === 1 && (
        <View style={styles.section}>
          <Text style={styles.label}>
            {t('setup.business_name', { defaultValue: 'Business name' })}
          </Text>
          <TextInput
            value={name}
            onChangeText={set_name}
            placeholder="Shree Sai Mess"
            style={styles.input}
          />
          <Text style={styles.label}>{t('setup.business_kind', { defaultValue: 'Type' })}</Text>
          <View style={styles.row}>
            {BUSINESS_KINDS.map((k) => (
              <Pressable
                key={k}
                accessibilityRole="button"
                onPress={() => set_kind(k)}
                style={[styles.chip, kind === k && styles.chip_active]}
              >
                <Text style={styles.chip_text}>{k.toUpperCase()}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={loading}
            onPress={() => void handle_create_business()}
            style={styles.primary_btn}
          >
            <Text style={styles.primary_btn_text}>
              {t('common.next', { defaultValue: 'Next' })}
            </Text>
          </Pressable>
        </View>
      )}

      {step === 2 && (
        <View style={styles.section}>
          <Text style={styles.label}>
            {t('setup.property_name', { defaultValue: 'Property name' })}
          </Text>
          <TextInput value={prop_name} onChangeText={set_prop_name} style={styles.input} />
          <Text style={styles.label}>{t('setup.address', { defaultValue: 'Address' })}</Text>
          <TextInput value={address} onChangeText={set_address} style={styles.input} />
          <Text style={styles.label}>{t('setup.city', { defaultValue: 'City' })}</Text>
          <TextInput value={city} onChangeText={set_city} style={styles.input} />
          <Text style={styles.label}>{t('setup.state', { defaultValue: 'State' })}</Text>
          <TextInput value={state_name} onChangeText={set_state_name} style={styles.input} />
          <Text style={styles.label}>{t('setup.pincode', { defaultValue: 'Pincode' })}</Text>
          <TextInput
            value={pincode}
            onChangeText={(v) => set_pincode(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            disabled={loading}
            onPress={() => void handle_create_property()}
            style={styles.primary_btn}
          >
            <Text style={styles.primary_btn_text}>
              {t('common.next', { defaultValue: 'Save property' })}
            </Text>
          </Pressable>
        </View>
      )}

      {step === 3 && (
        <View style={styles.section}>
          <Text style={styles.label}>
            {t('setup.upi_id', { defaultValue: 'UPI ID (optional)' })}
          </Text>
          <TextInput
            value={upi_id}
            onChangeText={set_upi_id}
            placeholder="name@upi"
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            disabled={loading}
            onPress={() => void handle_finish_upi(false)}
            style={styles.primary_btn}
          >
            <Text style={styles.primary_btn_text}>
              {t('setup.finish', { defaultValue: 'Save & finish' })}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={loading}
            onPress={() => void handle_finish_upi(true)}
            style={styles.secondary_btn}
          >
            <Text style={styles.secondary_text}>
              {t('common.skip', { defaultValue: 'Skip for now' })}
            </Text>
          </Pressable>
        </View>
      )}

      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, gap: 12, backgroundColor: '#ffffff' },
  section: { gap: 10, marginTop: 8 },
  title: { fontSize: 24, fontWeight: '700', color: '#111827' },
  muted: { fontSize: 14, color: '#6b7280' },
  label: { fontSize: 14, fontWeight: '600', color: '#374151' },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#d1d5db',
    justifyContent: 'center',
  },
  chip_active: { borderColor: '#ea580c', backgroundColor: '#fff7ed' },
  chip_text: { fontSize: 13, fontWeight: '600', color: '#111827' },
  primary_btn: {
    marginTop: 8,
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary_btn_text: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  secondary_btn: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d1d5db',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondary_text: { color: '#111827', fontSize: 15, fontWeight: '600' },
  error: { color: '#b91c1c', fontSize: 14 },
});
