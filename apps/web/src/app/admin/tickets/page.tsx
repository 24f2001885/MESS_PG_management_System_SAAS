'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { get_admin_api_base_url, read_csrf_token_from_cookie } from '@/lib/admin-api';

type TicketStatus = 'open' | 'acknowledged' | 'resolved' | 'closed';

interface AdminTicket {
  id: string;
  business_id: string | null;
  category: string;
  subject: string;
  body: string;
  status: TicketStatus;
  created_at: string;
}

const STATUS_FILTERS: Array<{ value: TicketStatus | ''; label: string }> = [
  { value: '', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'acknowledged', label: 'Acknowledged' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
];

export default function AdminTicketsPage() {
  const [status_filter, set_status_filter] = useState<TicketStatus | ''>('open');
  const [tickets, set_tickets] = useState<AdminTicket[]>([]);
  const [selected, set_selected] = useState<AdminTicket | null>(null);
  const [reply, set_reply] = useState('');
  const [loading, set_loading] = useState(true);
  const [error_msg, set_error_msg] = useState<string | null>(null);
  const [feedback, set_feedback] = useState<string | null>(null);

  const load_tickets = useCallback(async () => {
    set_loading(true);
    set_error_msg(null);
    const qs = status_filter ? `?status=${encodeURIComponent(status_filter)}` : '';
    try {
      const res = await fetch(`${get_admin_api_base_url()}/api/v1/tickets${qs}`, {
        credentials: 'include',
        cache: 'no-store',
        headers: { accept: 'application/json' },
      });
      if (!res.ok) {
        set_error_msg(`Failed to load tickets (HTTP ${res.status}).`);
        set_loading(false);
        return;
      }
      const json = (await res.json()) as { data?: AdminTicket[] };
      const all = Array.isArray(json.data) ? json.data : [];
      // Platform Admin A09 focuses on platform-level tickets (business_id = null).
      set_tickets(all.filter((tk) => tk.business_id === null));
    } catch {
      set_error_msg('Unable to reach API.');
    } finally {
      set_loading(false);
    }
  }, [status_filter]);

  useEffect(() => {
    void load_tickets();
  }, [load_tickets]);

  async function handle_reply(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || !reply.trim()) return;
    const csrf = read_csrf_token_from_cookie();
    const res = await fetch(
      `${get_admin_api_base_url()}/api/v1/tickets/${encodeURIComponent(selected.id)}/messages`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
        },
        body: JSON.stringify({ body: reply.trim() }),
      },
    );
    if (!res.ok) {
      set_error_msg(`Failed to send reply (HTTP ${res.status}).`);
      return;
    }
    set_reply('');
    set_feedback('Reply sent.');
  }

  async function handle_status(ticket: AdminTicket, next_status: TicketStatus) {
    const csrf = read_csrf_token_from_cookie();
    const res = await fetch(
      `${get_admin_api_base_url()}/api/v1/tickets/${encodeURIComponent(ticket.id)}`,
      {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
        },
        body: JSON.stringify({ status: next_status }),
      },
    );
    if (!res.ok) {
      set_error_msg(`Failed to update status (HTTP ${res.status}).`);
      return;
    }
    set_feedback(`Ticket marked ${next_status}.`);
    await load_tickets();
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
          <h1 style={{ margin: 0, fontSize: 24 }}>Platform Support Tickets (A09)</h1>
          <p className="mm-muted" style={{ margin: '4px 0 0' }}>
            Manage platform-level tickets (business_id = null).
          </p>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <Link href="/admin">Back to Admin</Link>
          <Link href="/admin/businesses">Businesses</Link>
        </div>
      </header>

      <section className="mm-card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.label}
            type="button"
            onClick={() => set_status_filter(f.value)}
            style={{
              minHeight: 40,
              padding: '0 14px',
              borderRadius: 8,
              border: '1px solid var(--mm-border)',
              fontWeight: status_filter === f.value ? 700 : 500,
              cursor: 'pointer',
            }}
          >
            {f.label}
          </button>
        ))}
      </section>

      {feedback ? (
        <div className="mm-card" role="status">
          {feedback}
        </div>
      ) : null}
      {error_msg ? (
        <div className="mm-card" role="alert">
          {error_msg}
        </div>
      ) : null}

      <section className="mm-card">
        {loading ? (
          <p className="mm-muted">Loading tickets...</p>
        ) : tickets.length === 0 ? (
          <p className="mm-muted">No platform tickets found.</p>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {tickets.map((tk) => (
              <article key={tk.id} className="mm-card" style={{ display: 'grid', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <strong>{tk.subject}</strong>
                  <span className="mm-muted">{`${tk.category} · ${tk.status}`}</span>
                </div>
                <p style={{ margin: 0 }}>{tk.body}</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => set_selected(tk)}>
                    Reply
                  </button>
                  {tk.status === 'open' && (
                    <button type="button" onClick={() => void handle_status(tk, 'acknowledged')}>
                      Acknowledge
                    </button>
                  )}
                  {(tk.status === 'open' || tk.status === 'acknowledged') && (
                    <button type="button" onClick={() => void handle_status(tk, 'resolved')}>
                      Resolve
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {selected && (
        <section className="mm-card" role="dialog" aria-label="Reply to ticket">
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>{`Reply: ${selected.subject}`}</h2>
          <form
            onSubmit={(e) => void handle_reply(e)}
            style={{ display: 'grid', gap: 10, maxWidth: 480 }}
          >
            <textarea
              required
              rows={3}
              value={reply}
              onChange={(e) => set_reply(e.target.value)}
              placeholder="Write your reply..."
              style={{ padding: 10 }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" style={{ minHeight: 44, padding: '0 16px' }}>
                Send reply
              </button>
              <button
                type="button"
                onClick={() => set_selected(null)}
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
