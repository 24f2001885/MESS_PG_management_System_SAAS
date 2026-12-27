export default function PrivacyPage() {
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section className="mm-card">
        <h1 style={{ fontSize: 24, margin: '0 0 8px' }}>
          Privacy Policy, Terms &amp; Account Deletion
        </h1>
        <p className="mm-muted" style={{ margin: 0 }}>
          Public legal documentation placeholder for store compliance and user transparency.
        </p>
      </section>

      <section className="mm-card">
        <h2 style={{ fontSize: 20, margin: '0 0 8px' }}>Privacy Policy</h2>
        <p style={{ margin: 0 }}>
          The final MessMate privacy policy covering personal data handling, consents, retention,
          and security safeguards will be published here before production launch.
        </p>
      </section>

      <section className="mm-card">
        <h2 style={{ fontSize: 20, margin: '0 0 8px' }}>Terms of Service</h2>
        <p style={{ margin: 0 }}>
          The final terms governing owners, staff, members, and seekers using the MessMate platform
          will be published here before production launch.
        </p>
      </section>

      <section className="mm-card">
        <h2 style={{ fontSize: 20, margin: '0 0 8px' }}>Account Deletion</h2>
        <p style={{ margin: 0 }}>
          Users will be able to submit an account deletion request from this URL or inside the
          MessMate mobile app settings.
        </p>
      </section>
    </div>
  );
}
