'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  change_admin_user_phone,
  list_admin_businesses,
  update_admin_business,
  type AdminBusiness,
  type VerificationStatus,
} from '@/lib/admin-api';

const STATUS_FILTERS: Array<{ value: VerificationStatus | ''; label: string }> = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'verified', label: 'Verified' },
  { value: 'rejected', label: 'Rejected' },
];

export default function AdminBusinessesPage() {
  const [verification_status, set_verification_status] = useState<VerificationStatus | ''>(
    'pending',
  );
  const [businesses, set_businesses] = useState<AdminBusiness[]>([]);
  const [loading, set_loading] = useState(true);
  const [error_msg, set_error_msg] = useState<string | null>(null);
  const [unauthorized, set_unauthorized] = useState(false);

  const [selected_business, set_selected_business] = useState<AdminBusiness | null>(null);
  const [action_reason, set_action_reason] = useState('');
  const [action_mode, set_action_mode] = useState<
    'verify' | 'reject' | 'suspend' | 'unsuspend' | 'phone' | null
  >(null);
  const [new_phone, set_new_phone] = useState('');
  const [submitting, set_submitting] = useState(false);
  const [feedback, set_feedback] = useState<string | null>(null);

  const load_businesses = useCallback(async () => {
    set_loading(true);
    set_error_msg(null);
    set_unauthorized(false);
    const result = await list_admin_businesses({ verification_status });
    if (result.ok) {
      set_businesses(result.data);
    } else {
      if (result.status === 401 || result.status === 403) {
        set_unauthorized(true);
      }
      set_error_msg(result.message);
    }
    set_loading(false);
  }, [verification_status]);

  useEffect(() => {
    void load_businesses();
  }, [load_businesses]);

  function open_action(
    business: AdminBusiness,
    mode: 'verify' | 'reject' | 'suspend' | 'unsuspend' | 'phone',
  ) {
    set_selected_business(business);
    set_action_mode(mode);
    set_action_reason('');
    set_new_phone('');
    set_feedback(null);
  }

  function close_action() {
    set_selected_business(null);
    set_action_mode(null);
    set_action_reason('');
    set_new_phone('');
  }

  async function handle_submit_action(event: React.FormEvent) {
    event.preventDefault();
    if (!selected_business || !action_mode) return;
    const trimmed_reason = action_reason.trim();
    if (trimmed_reason.length < 3) {
      set_error_msg('A reason (at least 3 characters) is required for every admin action.');
      return;
    }

    set_submitting(true);
    set_error_msg(null);

    if (action_mode === 'phone') {
      const normalized_phone = new_phone.trim();
      if (!/^\+91[6-9]\d{9}$/.test(normalized_phone)) {
        set_error_msg('Enter a valid Indian E.164 phone number (+91 followed by 10 digits).');
        set_submitting(false);
        return;
      }
      const res = await change_admin_user_phone(selected_business.owner_user_id, {
        phone: normalized_phone,
        reason: trimmed_reason,
      });
      if (!res.ok) {
        set_error_msg(res.message);
      } else {
        set_feedback(
          `Updated phone for ${selected_business.owner_name} and revoked active sessions.`,
        );
        close_action();
        await load_businesses();
      }
    } else {
      const payload: {
        verification_status?: VerificationStatus;
        suspended?: boolean;
        reason: string;
      } = { reason: trimmed_reason };

      if (action_mode === 'verify') payload.verification_status = 'verified';
      if (action_mode === 'reject') payload.verification_status = 'rejected';
      if (action_mode === 'suspend') payload.suspended = true;
      if (action_mode === 'unsuspend') payload.suspended = false;

      const res = await update_admin_business(selected_business.id, payload);
      if (!res.ok) {
        set_error_msg(res.message);
      } else {
        set_feedback(`Updated ${selected_business.name}.`);
        close_action();
        await load_businesses();
      }
    }

    set_submitting(false);
  }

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
          <h1 style={{ margin: 0, fontSize: 24 }}>Admin Businesses</h1>
          <p className="mm-muted" style={{ margin: '4px 0 0' }}>
            Verify, reject, suspend businesses, and handle admin-assisted phone number changes.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <Link href="/admin">Back to Admin</Link>
          <Link href="/admin/audit-logs">Audit Logs</Link>
        </div>
      </header>

      <section
        className="mm-card"
        style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
      >
        <span style={{ fontWeight: 600, fontSize: 14 }}>Filter status:</span>
        {STATUS_FILTERS.map((f) => {
          const active = verification_status === f.value;
          return (
            <button
              key={f.label}
              type="button"
              onClick={() => set_verification_status(f.value)}
              style={{
                minHeight: 40,
                padding: '0 14px',
                borderRadius: 8,
                border: '1px solid var(--mm-border)',
                fontWeight: active ? 700 : 500,
                cursor: 'pointer',
              }}
            >
              {f.label}
            </button>
          );
        })}
      </section>

      {feedback && (
        <div className="mm-card" role="status" style={{ borderColor: '#16a34a' }}>
          {feedback}
        </div>
      )}

      {error_msg && (
        <div className="mm-card" role="alert" style={{ borderColor: '#dc2626' }}>
          <strong>{unauthorized ? 'Admin access required.' : 'Error:'}</strong> {error_msg}
        </div>
      )}

      <section className="mm-card" style={{ overflowX: 'auto' }}>
        {loading ? (
          <p className="mm-muted">Loading businesses...</p>
        ) : businesses.length === 0 ? (
          <p className="mm-muted">No businesses match the selected filter.</p>
        ) : (
          <table
            style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 14 }}
          >
            <thead>
              <tr>
                <th style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>
                  Business
                </th>
                <th style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>Owner</th>
                <th style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>Status</th>
                <th style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>City</th>
                <th style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {businesses.map((biz) => (
                <tr key={biz.id}>
                  <td style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>
                    <div style={{ fontWeight: 600 }}>{biz.name}</div>
                    <div className="mm-muted" style={{ fontSize: 12 }}>
                      {biz.kind}
                    </div>
                  </td>
                  <td style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>
                    <div>{biz.owner_name}</div>
                    <div className="mm-muted" style={{ fontSize: 12 }}>
                      {biz.owner_phone_masked}
                    </div>
                  </td>
                  <td style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>
                    <span>{biz.verification_status}</span>
                    {biz.suspended ? <span> (suspended)</span> : null}
                  </td>
                  <td style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>
                    {biz.city ?? '-'}
                  </td>
                  <td style={{ padding: 10, borderBottom: '1px solid var(--mm-border)' }}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button type="button" onClick={() => open_action(biz, 'verify')}>
                        Verify
                      </button>
                      <button type="button" onClick={() => open_action(biz, 'reject')}>
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => open_action(biz, biz.suspended ? 'unsuspend' : 'suspend')}
                      >
                        {biz.suspended ? 'Unsuspend' : 'Suspend'}
                      </button>
                      <button type="button" onClick={() => open_action(biz, 'phone')}>
                        Change phone
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {selected_business && action_mode && (
        <section className="mm-card" role="dialog" aria-label="Admin action confirmation">
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>
            {action_mode === 'phone'
              ? `Change owner phone for ${selected_business.name}`
              : `${action_mode.toUpperCase()} ${selected_business.name}`}
          </h2>
          <form
            onSubmit={(e) => void handle_submit_action(e)}
            style={{ display: 'grid', gap: 12, maxWidth: 480 }}
          >
            {action_mode === 'phone' && (
              <label style={{ display: 'grid', gap: 4 }}>
                <span>New Phone (+91XXXXXXXXXX)</span>
                <input
                  type="tel"
                  required
                  value={new_phone}
                  onChange={(e) => set_new_phone(e.target.value)}
                  placeholder="+919876543210"
                  style={{ minHeight: 44, padding: '0 10px' }}
                />
              </label>
            )}
            <label style={{ display: 'grid', gap: 4 }}>
              <span>Mandatory Reason</span>
              <textarea
                required
                minLength={3}
                rows={3}
                value={action_reason}
                onChange={(e) => set_action_reason(e.target.value)}
                placeholder="Explain why this admin action is being taken"
                style={{ padding: 10 }}
              />
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="submit"
                disabled={submitting}
                style={{ minHeight: 44, padding: '0 16px' }}
              >
                {submitting ? 'Saving...' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={close_action}
                style={{ minHeight: 44, padding: '0 16px' }}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
