const ADMIN_NAV_ITEMS = [
  'Businesses',
  'Referrals',
  'Reviews',
  'Ads',
  'Plans',
  'Tickets',
  'Audit log',
] as const;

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
          {ADMIN_NAV_ITEMS.map((label) => (
            <li
              key={label}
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
              {label}
            </li>
          ))}
        </ul>
      </aside>

      <section className="mm-card">
        <h1 style={{ fontSize: 24, margin: '0 0 8px' }}>Admin Control Panel</h1>
        <p className="mm-muted" style={{ margin: '0 0 12px' }}>
          Platform operations console (Priority #1).
        </p>
        <p style={{ margin: 0 }}>
          Select a module from the sidebar once admin authentication and backend APIs are connected.
          This web panel is exclusively for MessMate platform administrators.
        </p>
      </section>
    </div>
  );
}
