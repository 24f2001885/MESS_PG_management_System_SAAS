export const dynamic = 'force-dynamic';

export default function ListingsPage() {
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section className="mm-card">
        <h1 style={{ fontSize: 24, margin: '0 0 8px' }}>Find a Mess or PG</h1>
        <p className="mm-muted" style={{ margin: 0 }}>
          Public read-only discovery listings rendered on the server (SSR) for search engines.
        </p>
      </section>

      <section className="mm-card">
        <h2 style={{ fontSize: 20, margin: '0 0 8px' }}>Verified Listings</h2>
        <p className="mm-muted" style={{ margin: 0 }}>
          Verified mess, PG, and mess-cum-PG listings will appear here once public discovery APIs
          are connected. To join or manage a property, use the MessMate mobile app.
        </p>
      </section>
    </div>
  );
}
