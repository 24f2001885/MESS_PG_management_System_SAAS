'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { list_admin_audit_logs, type AdminAuditLogEntry } from '@/lib/admin-api';

export default function AdminAuditLogsPage() {
  const [entries, set_entries] = useState<AdminAuditLogEntry[]>([]);
  const [cursor, set_cursor] = useState<string | null>(null);
  const [next_cursor, set_next_cursor] = useState<string | null>(null);
  const [loading, set_loading] = useState(true);
  const [error_msg, set_error_msg] = useState<string | null>(null);
  const [action_filter, set_action_filter] = useState('');

  const load_logs = useCallback(
    async (page_cursor: string | null, append: boolean) => {
      set_loading(true);
      set_error_msg(null);
      const res = await list_admin_audit_logs({
        cursor: page_cursor,
        action: action_filter.trim() || undefined,
      });
      if (res.ok) {
        set_entries((prev) => (append ? [...prev, ...res.data] : res.data));
        const meta_cursor = typeof res.meta?.next_cursor === 'string' ? res.meta.next_cursor : null;
        set_next_cursor(meta_cursor);
        set_cursor(meta_cursor);
      } else {
        set_error_msg(res.message);
      }
      set_loading(false);
    },
    [action_filter],
  );

  useEffect(() => {
    void load_logs(null, false);
  }, [load_logs]);

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <header
        className="mm-card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 24 }}>Audit Logs</h1>
          <p className="mm-muted" style={{ margin: '4px 0 0' }}>
            Cursor-paginated log of administrative and tenant mutations with masked PII.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <Link href="/admin">Back to Admin</Link>
          <Link href="/admin/businesses">Businesses</Link>
        </div>
      </header>

      <section
        className="mm-card"
        style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
      >
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span>Action filter</span>
          <input
            type="text"
            value={action_filter}
            onChange={(e) => set_action_filter(e.target.value)}
            placeholder="e.g. business.verified"
            style={{ minHeight: 40, padding: '0 10px' }}
          />
        </label>
        <button
          type="button"
          onClick={() => void load_logs(null, false)}
          style={{ minHeight: 40, padding: '0 14px' }}
        >
          Refresh
        </button>
      </section>

      {error_msg && (
        <div className="mm-card" role="alert" style={{ borderColor: '#dc2626' }}>
          <strong>Error:</strong> {error_msg}
        </div>
      )}

      <section className="mm-card" style={{ overflowX: 'auto' }}>
        {loading && entries.length === 0 ? (
          <p className="mm-muted">Loading audit logs...</p>
        ) : entries.length === 0 ? (
          <p className="mm-muted">No audit log entries found.</p>
        ) : (
          <table
            style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}
          >
            <thead>
              <tr>
                <th style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>
                  Timestamp
                </th>
                <th style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>Action</th>
                <th style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>Entity</th>
                <th style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>Actor</th>
                <th style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>
                  Changes (masked)
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td
                    style={{
                      padding: 10,
                      borderBottom: '1px solid var(--mm-border)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {new Date(entry.created_at).toLocaleString()}
                  </td>
                  <td
                    style={{
                      padding: 10,
                      borderBottom: '1px solid var(--mm-border)',
                      fontWeight: 600,
                    }}
                  >
                    {entry.action}
                  </td>
                  <td style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>
                    {entry.entity_type} ({entry.entity_id})
                  </td>
                  <td style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>
                    {entry.actor_label ?? entry.actor_id ?? 'system'}
                  </td>
                  <td style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>
                    <code style={{ fontSize: 12 }}>{JSON.stringify(entry.changes)}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {next_cursor && (
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              disabled={loading}
              onClick={() => void load_logs(cursor, true)}
              style={{ minHeight: 44, padding: '0 16px' }}
            >
              {loading ? 'Loading...' : 'Load more'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
