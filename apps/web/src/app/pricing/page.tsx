interface PricingSlab {
  plan_name: string;
  active_members: string;
  price_monthly: string;
  has_ads: 'Yes' | 'No';
  whatsapp_quota: string;
}

const PRICING_SLABS: readonly PricingSlab[] = [
  {
    plan_name: 'Lite',
    active_members: 'Up to 25',
    price_monthly: '₹0',
    has_ads: 'Yes',
    whatsapp_quota: 'None (app only)',
  },
  {
    plan_name: 'Starter',
    active_members: 'Up to 30',
    price_monthly: '₹199',
    has_ads: 'No',
    whatsapp_quota: '300',
  },
  {
    plan_name: 'Growth',
    active_members: '31–75',
    price_monthly: '₹399',
    has_ads: 'No',
    whatsapp_quota: '900',
  },
  {
    plan_name: 'Pro',
    active_members: '76–150',
    price_monthly: '₹699',
    has_ads: 'No',
    whatsapp_quota: '2,000',
  },
  {
    plan_name: 'Large',
    active_members: '151–300',
    price_monthly: '₹1,199',
    has_ads: 'No',
    whatsapp_quota: '4,000',
  },
  {
    plan_name: 'Custom',
    active_members: '300+',
    price_monthly: 'Quote',
    has_ads: 'No',
    whatsapp_quota: 'Quote',
  },
];

const CELL_STYLE = {
  padding: '12px 16px',
  borderBottom: '1px solid var(--mm-border)',
  textAlign: 'left' as const,
};

export default function PricingPage() {
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section className="mm-card">
        <h1 style={{ fontSize: 24, margin: '0 0 8px' }}>Owner Subscription Plans</h1>
        <p style={{ margin: '0 0 8px' }}>
          Predictable monthly slabs based on active members. Digital subscriptions are purchased on
          the web only.
        </p>
        <p className="mm-muted" style={{ margin: 0 }}>
          Includes a 15-day ad-free trial. All prices exclude GST.
        </p>
      </section>

      <section className="mm-card mm-table-wrap">
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 16 }}>
          <thead>
            <tr>
              <th style={CELL_STYLE}>Plan</th>
              <th style={CELL_STYLE}>Active members</th>
              <th style={CELL_STYLE}>Price / month</th>
              <th style={CELL_STYLE}>Ads</th>
              <th style={CELL_STYLE}>WhatsApp messages included</th>
            </tr>
          </thead>
          <tbody>
            {PRICING_SLABS.map((slab) => (
              <tr key={slab.plan_name}>
                <td style={{ ...CELL_STYLE, fontWeight: 600 }}>{slab.plan_name}</td>
                <td style={{ ...CELL_STYLE }} className="mm-tabular">
                  {slab.active_members}
                </td>
                <td style={{ ...CELL_STYLE, fontWeight: 600 }} className="mm-tabular">
                  {slab.price_monthly}
                </td>
                <td style={CELL_STYLE}>{slab.has_ads}</td>
                <td style={CELL_STYLE} className="mm-tabular">
                  {slab.whatsapp_quota}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mm-card">
        <p className="mm-muted" style={{ margin: 0 }}>
          No mess or PG operational dashboard is hosted on the web. Sign in on the MessMate Android
          or iOS app to run daily operations.
        </p>
      </section>
    </div>
  );
}
