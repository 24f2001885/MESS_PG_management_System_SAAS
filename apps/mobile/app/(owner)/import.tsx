import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  approve_import_job,
  create_import_job,
  create_upload_url,
  type ImportJob,
} from '../../src/api/business';
import { ApiClientError } from '../../src/api/http';
import { use_session_store } from '../../src/store/session';

export default function CsvImportScreen() {
  const { t } = useTranslation();
  const memberships = use_session_store((s) => s.memberships);
  const active_membership_id = use_session_store((s) => s.active_membership_id);
  const active = memberships.find((m) => m.id === active_membership_id) ?? memberships[0];

  const [csv_name, set_csv_name] = useState('members.csv');
  const [csv_size, set_csv_size] = useState('1024');
  const [job, set_job] = useState<ImportJob | null>(null);
  const [loading, set_loading] = useState(false);
  const [error_msg, set_error_msg] = useState<string | null>(null);
  const [approved_msg, set_approved_msg] = useState<string | null>(null);

  const error_count = job ? job.rows.filter((r) => r.status === 'error').length : 0;

  async function handle_start_import() {
    if (!active?.business_id) return;
    set_loading(true);
    set_error_msg(null);
    set_approved_msg(null);
    try {
      const { s3_key } = await create_upload_url(active.business_id, {
        content_type: 'text/csv',
        size: Number.parseInt(csv_size, 10) || 1024,
        kind: 'csv_import',
      });
      const created = await create_import_job(active.business_id, {
        source: 'csv',
        s3_key,
      });
      set_job(created);
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Failed to start import.');
    } finally {
      set_loading(false);
    }
  }

  async function handle_approve() {
    if (!active?.business_id || !job || error_count > 0) return;
    set_loading(true);
    set_error_msg(null);
    try {
      const res = await approve_import_job(active.business_id, job.id);
      set_approved_msg(`Imported ${res.imported_count} members.`);
    } catch (err: unknown) {
      set_error_msg(err instanceof ApiClientError ? err.message : 'Approval failed.');
    } finally {
      set_loading(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('import.title', { defaultValue: 'CSV Member Import' })}</Text>
      <Text style={styles.muted}>Columns: full_name, phone, joined_on, opening_due_rupees</Text>

      <TextInput
        value={csv_name}
        onChangeText={set_csv_name}
        placeholder="members.csv"
        style={styles.input}
      />
      <TextInput
        value={csv_size}
        onChangeText={set_csv_size}
        keyboardType="number-pad"
        placeholder="Size (bytes)"
        style={styles.input}
      />

      <Pressable
        accessibilityRole="button"
        disabled={loading}
        onPress={() => void handle_start_import()}
        style={styles.primary_btn}
      >
        <Text style={styles.primary_btn_text}>
          {loading
            ? t('common.loading', { defaultValue: 'Processing...' })
            : t('import.upload_cta', { defaultValue: 'Upload & Validate CSV' })}
        </Text>
      </Pressable>

      {error_msg ? <Text style={styles.error}>{error_msg}</Text> : null}
      {approved_msg ? <Text style={styles.success}>{approved_msg}</Text> : null}

      {job && (
        <View style={{ flex: 1, gap: 10 }}>
          <Text style={styles.muted}>{`Rows: ${job.rows.length} · Errors: ${error_count}`}</Text>
          <FlatList
            data={job.rows}
            keyExtractor={(r) => r.id}
            contentContainerStyle={{ gap: 8 }}
            renderItem={({ item }) => (
              <View style={[styles.row_card, item.status === 'error' && styles.row_error]}>
                <Text
                  style={styles.row_title}
                >{`#${item.row_number} ${item.parsed_data.full_name} (${item.status})`}</Text>
                <Text style={styles.muted}>{item.parsed_data.phone}</Text>
                {item.errors.length > 0 ? (
                  <Text style={styles.error}>{item.errors.join(', ')}</Text>
                ) : null}
              </View>
            )}
          />
          <Pressable
            accessibilityRole="button"
            disabled={loading || error_count > 0}
            onPress={() => void handle_approve()}
            style={[styles.primary_btn, error_count > 0 && styles.btn_disabled]}
          >
            <Text style={styles.primary_btn_text}>
              {error_count > 0
                ? t('import.fix_errors', { defaultValue: 'Fix errors before approving' })
                : t('import.approve_cta', { defaultValue: 'Approve import' })}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 12, backgroundColor: '#ffffff' },
  title: { fontSize: 22, fontWeight: '700', color: '#111827' },
  muted: { fontSize: 13, color: '#6b7280' },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  row_card: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 10, padding: 12, gap: 4 },
  row_error: { borderColor: '#dc2626', backgroundColor: '#fef2f2' },
  row_title: { fontSize: 14, fontWeight: '700', color: '#111827' },
  primary_btn: {
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btn_disabled: { backgroundColor: '#9ca3af' },
  primary_btn_text: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  error: { color: '#b91c1c', fontSize: 13 },
  success: { color: '#15803d', fontSize: 14, fontWeight: '600' },
});
