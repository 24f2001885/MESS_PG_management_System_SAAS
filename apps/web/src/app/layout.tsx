import type { Metadata } from 'next';
import Link from 'next/link';
import { Noto_Sans, Noto_Sans_Devanagari } from 'next/font/google';
import type { ReactNode } from 'react';

const NOTO_SANS = Noto_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-sans',
  display: 'swap',
});

const NOTO_SANS_DEVANAGARI = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-devanagari',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'MessMate Platform',
  description:
    'Public discovery, owner subscription billing, platform admin, and legal pages for MessMate.',
};

const THEME_CSS = `
  :root {
    --mm-primary: #0F6B5C;
    --mm-secondary: #B45309;
    --mm-background: #FAFAF7;
    --mm-surface: #FFFFFF;
    --mm-text: #1C2321;
    --mm-muted-text: #55615D;
    --mm-success: #1B6E34;
    --mm-warning: #7A5800;
    --mm-attention: #A84300;
    --mm-error: #B3261E;
    --mm-info: #1D5FA8;
    --mm-border: #DCE3E0;
  }

  @media (prefers-color-scheme: dark) {
    :root {
      --mm-primary: #5FD0B8;
      --mm-secondary: #F5B455;
      --mm-background: #121615;
      --mm-surface: #1C2220;
      --mm-text: #EDF2F0;
      --mm-muted-text: #A7B4AF;
      --mm-success: #6FD08C;
      --mm-warning: #EBC45A;
      --mm-attention: #FF9B5C;
      --mm-error: #FF8A80;
      --mm-info: #85BBF5;
      --mm-border: #2E3835;
    }
  }

  * {
    box-sizing: border-box;
  }

  html,
  body {
    margin: 0;
    padding: 0;
    background-color: var(--mm-background);
    color: var(--mm-text);
    font-family: var(--font-noto-sans), var(--font-noto-devanagari), sans-serif;
    font-size: 16px;
    line-height: 1.5;
  }

  a {
    color: var(--mm-primary);
  }

  .mm-header {
    background-color: var(--mm-surface);
    border-bottom: 1px solid var(--mm-border);
    padding: 12px 24px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .mm-brand {
    font-size: 20px;
    font-weight: 700;
    text-decoration: none;
    color: var(--mm-primary);
  }

  .mm-nav {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
  }

  .mm-nav a {
    text-decoration: none;
    font-size: 14px;
    font-weight: 500;
    min-height: 48px;
    display: inline-flex;
    align-items: center;
  }

  .mm-main {
    max-width: 1120px;
    margin: 0 auto;
    padding: 24px;
  }

  .mm-card {
    background-color: var(--mm-surface);
    border: 1px solid var(--mm-border);
    border-radius: 12px;
    padding: 20px;
  }

  .mm-muted {
    color: var(--mm-muted-text);
    font-size: 14px;
  }

  .mm-tabular {
    font-variant-numeric: tabular-nums;
  }

  .mm-table-wrap {
    overflow-x: auto;
  }

  .mm-footer {
    max-width: 1120px;
    margin: 0 auto;
    padding: 24px;
    border-top: 1px solid var(--mm-border);
    color: var(--mm-muted-text);
    font-size: 14px;
  }
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${NOTO_SANS.variable} ${NOTO_SANS_DEVANAGARI.variable}`}>
      <head>
        <style>{THEME_CSS}</style>
      </head>
      <body>
        <header className="mm-header">
          <Link href="/" className="mm-brand">
            MessMate
          </Link>
          <nav className="mm-nav" aria-label="Platform navigation">
            <Link href="/listings">Listings</Link>
            <Link href="/pricing">Pricing</Link>
            <Link href="/admin">Admin</Link>
            <Link href="/privacy">Privacy &amp; Terms</Link>
          </nav>
        </header>
        <main className="mm-main">{children}</main>
        <footer className="mm-footer">
          MessMate Platform Web — Admin, public discovery, owner subscription billing &amp; legal
          only. Daily mess and PG operations run in the Android and iOS mobile app.
        </footer>
      </body>
    </html>
  );
}
