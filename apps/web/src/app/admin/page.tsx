import Link from 'next/link';

const ADMIN_NAV_ITEMS: Array<{ label: string; href: string | null }> = [
  { label: 'Businesses', href: '/admin/businesses' },
  { label: 'Referrals', href: null },
  { label: 'Reviews', href: null },
  { label: 'Ads', href: null },
  { label: 'Plans', href: null },
  { label: 'Tickets', href: null },
  { label: 'Audit log', href: '/admin/audit-logs' },
];

export default function AdminPage() {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(200px, 240px) 1fr',
        gap: 24,
        alignItems: 'start',
      }}
    >
      <aside className="mm-card" aria-label="Admin sidebar navigation">
        <h2 style={{ fontSize: 20, margin: '0 0 12px' }}>Admin Menu</h2>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 }}>
          {ADMIN_NAV_ITEMS.map((item) => (
            <li key={item.label}>
              {item.href ? (
                <Link
                  href={item.href}
                  style={{
                    minHeight: 48,
                    padding: '0 12px',
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    border: '1px solid var(--mm-border)',
                    fontSize: 14,
                    fontWeight: 600,
                    textDecoration: 'none',
                    color: 'inherit',
                  }}
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  className="mm-muted"
                  style={{
                    minHeight: 48,
                    padding: '0 12px',
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    border: '1px solid var(--mm-border)',
                    fontSize: 14,
                    fontWeight: 500,
                  }}
                >
                  {item.label}
                </span>
              )}
            </li>
          ))}
        </ul>
      </aside>

      <section className="mm-card">
        <h1 style={{ fontSize: 24, margin: '0 0 8px' }}>Admin Control Panel</h1>
        <p className="mm-muted" style={{ margin: '0 0 12px' }}>
          Platform operations console (Priority #1).
        </p>
        <p style={{ margin: '0 0 16px' }}>
          Select Businesses to review pending verifications, suspend accounts, or process
          admin-assisted phone changes. Open Audit log to inspect masked operational events.
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Link href="/admin/businesses" style={{ fontWeight: 600 }}>
            Manage businesses
          </Link>
          <Link href="/admin/audit-logs" style={{ fontWeight: 600 }}>
            View audit logs
          </Link>
        </div>
      </section>
    </div>
  );
}
