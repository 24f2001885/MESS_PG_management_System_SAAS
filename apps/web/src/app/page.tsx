import Link from 'next/link';
import { get_api_health } from '@/lib/api-client';

export const dynamic = 'force-dynamic';

const PLATFORM_LINKS = [
  {
    href: '/listings',
    title: 'Browse Listings',
    description: 'Public read-only mess and PG discovery rendered for search engines.',
  },
  {
    href: '/pricing',
    title: 'Owner Plans',
    description: 'Predictable monthly subscription slabs. Web-only billing for owners.',
  },
  {
    href: '/admin',
    title: 'Admin Control Panel',
    description: 'Platform console for businesses, referrals, reviews, ads, plans, and audit logs.',
  },
  {
    href: '/privacy',
    title: 'Privacy & Terms',
    description: 'Privacy policy, terms of service, and account deletion information.',
  },
] as const;

export default async function HomePage() {
  const health_result = await get_api_health();

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section className="mm-card">
        <h1 style={{ fontSize: 24, margin: '0 0 8px' }}>MessMate Platform Web</h1>
        <p style={{ margin: '0 0 12px' }}>
          Public discovery, owner subscription billing, platform admin, and legal pages.
        </p>
        <p className="mm-muted" style={{ margin: 0 }}>
          All daily mess and PG operations (owner, staff, member, and seeker workflows) run in the
          MessMate Android and iOS app.
        </p>
      </section>

      <section className="mm-card" aria-label="API health status">
        <h2 style={{ fontSize: 20, margin: '0 0 12px' }}>Service Health</h2>
        {health_result.ok ? (
          <div style={{ display: 'grid', gap: 8 }}>
            <p style={{ margin: 0, color: 'var(--mm-success)', fontWeight: 600 }}>
              OK — All services are healthy
            </p>
            <p className="mm-muted" style={{ margin: 0 }}>
              API: {health_result.data.status} · Database: {health_result.data.database} · Cache:{' '}
              {health_result.data.cache}
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            <p style={{ margin: 0, color: 'var(--mm-error)', fontWeight: 600 }}>
              UNAVAILABLE — {health_result.code}
            </p>
            <p className="mm-muted" style={{ margin: 0 }}>
              {health_result.message}
              {health_result.request_id ? ` (request_id: ${health_result.request_id})` : ''}
            </p>
          </div>
        )}
      </section>

      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 16,
        }}
      >
        {PLATFORM_LINKS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="mm-card"
            style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}
          >
            <h2 style={{ fontSize: 20, margin: '0 0 8px', color: 'var(--mm-primary)' }}>
              {item.title}
            </h2>
            <p className="mm-muted" style={{ margin: 0 }}>
              {item.description}
            </p>
          </Link>
        ))}
      </section>
    </div>
  );
}
