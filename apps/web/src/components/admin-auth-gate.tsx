'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  get_admin_session,
  sign_in_admin,
  sign_out_admin,
  type AdminSessionUser,
} from '@/lib/admin-api';

interface AdminAuthGateProps {
  children: ReactNode;
}

export function AdminAuthGate({ children }: AdminAuthGateProps) {
  const [session_user, set_session_user] = useState<AdminSessionUser | null>(null);
  const [checking, set_checking] = useState(true);
  const [phone, set_phone] = useState('');
  const [password, set_password] = useState('');
  const [submitting, set_submitting] = useState(false);
  const [error_msg, set_error_msg] = useState<string | null>(null);

  const check_session = useCallback(async () => {
    set_checking(true);
    const res = await get_admin_session();
    if (res.ok) {
      set_session_user(res.data);
      set_error_msg(null);
    } else {
      set_session_user(null);
      if (res.status === 403) {
        set_error_msg(res.message);
      }
    }
    set_checking(false);
  }, []);

  useEffect(() => {
    void check_session();
  }, [check_session]);

  async function handle_sign_in(event: React.FormEvent) {
    event.preventDefault();
    const trimmed_phone = phone.trim();
    if (!trimmed_phone || !password) {
      set_error_msg('Enter your admin phone number and password.');
      return;
    }

    set_submitting(true);
    set_error_msg(null);
    const res = await sign_in_admin({ phone: trimmed_phone, password });
    if (res.ok) {
      set_session_user(res.data);
      set_password('');
    } else {
      set_error_msg(res.message);
    }
    set_submitting(false);
  }

  async function handle_sign_out() {
    await sign_out_admin();
    set_session_user(null);
    set_password('');
    set_error_msg(null);
  }

  if (checking) {
    return (
      <section
        className="mm-card"
        aria-live="polite"
        style={{ maxWidth: 460, margin: '24px auto' }}
      >
        <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>Admin Sign-in</h1>
        <p className="mm-muted" style={{ margin: 0 }}>
          Checking platform admin session…
        </p>
      </section>
    );
  }

  if (!session_user) {
    return (
      <section className="mm-card" style={{ maxWidth: 460, margin: '24px auto' }}>
        <h1 style={{ fontSize: 24, margin: '0 0 8px' }}>Admin Sign-in</h1>
        <p className="mm-muted" style={{ margin: '0 0 16px' }}>
          Sign in with a Platform Admin account to access the control panel.
        </p>

        {error_msg ? (
          <div
            role="alert"
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              border: '1px solid var(--mm-error)',
              color: 'var(--mm-error)',
              marginBottom: 16,
              fontSize: 14,
            }}
          >
            {error_msg}
          </div>
        ) : null}

        <form onSubmit={(e) => void handle_sign_in(e)} style={{ display: 'grid', gap: 14 }}>
          <label style={{ display: 'grid', gap: 6 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>Phone number</span>
            <input
              type="tel"
              name="phone"
              autoComplete="tel"
              placeholder="+919000000001"
              value={phone}
              onChange={(e) => set_phone(e.target.value)}
              required
              style={{
                minHeight: 48,
                padding: '0 12px',
                borderRadius: 8,
                border: '1px solid var(--mm-border)',
                fontSize: 16,
              }}
            />
          </label>

          <label style={{ display: 'grid', gap: 6 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>Password</span>
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              placeholder="Enter admin password"
              value={password}
              onChange={(e) => set_password(e.target.value)}
              required
              style={{
                minHeight: 48,
                padding: '0 12px',
                borderRadius: 8,
                border: '1px solid var(--mm-border)',
                fontSize: 16,
              }}
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            style={{
              minHeight: 48,
              padding: '0 16px',
              borderRadius: 8,
              border: 'none',
              backgroundColor: 'var(--mm-primary)',
              color: '#FFFFFF',
              fontSize: 16,
              fontWeight: 600,
              cursor: submitting ? 'not-allowed' : 'pointer',
              opacity: submitting ? 0.7 : 1,
            }}
          >
            {submitting ? 'Signing in…' : 'Sign in as Admin'}
          </button>
        </form>
      </section>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div
        className="mm-card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
          padding: '10px 16px',
        }}
      >
        <span style={{ fontSize: 14 }}>
          Signed in as <strong>{session_user.full_name ?? 'Platform Admin'}</strong> (
          {session_user.phone})
        </span>
        <button
          type="button"
          onClick={() => void handle_sign_out()}
          style={{
            minHeight: 40,
            padding: '0 14px',
            borderRadius: 8,
            border: '1px solid var(--mm-border)',
            backgroundColor: 'transparent',
            color: 'inherit',
            fontSize: 14,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Sign out
        </button>
      </div>
      {children}
    </div>
  );
}
