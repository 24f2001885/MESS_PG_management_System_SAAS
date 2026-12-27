import { expect, test } from '@playwright/test';

const ADMIN_ITEMS = [
  'Businesses',
  'Referrals',
  'Reviews',
  'Ads',
  'Plans',
  'Tickets',
  'Audit log',
] as const;

test('home page renders platform shell and health section', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'MessMate Platform Web' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Service Health' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Listings' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Pricing' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Admin' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Privacy & Terms' })).toBeVisible();
});

test('listings page renders public discovery shell', async ({ page }) => {
  await page.goto('/listings');
  await expect(page.getByRole('heading', { name: 'Find a Mess or PG' })).toBeVisible();
});

test('admin page renders control panel sidebar shell', async ({ page }) => {
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Admin Control Panel' })).toBeVisible();
  for (const item of ADMIN_ITEMS) {
    await expect(page.getByText(item, { exact: true })).toBeVisible();
  }
});

test('pricing page renders subscription slabs and GST note', async ({ page }) => {
  await page.goto('/pricing');
  await expect(page.getByRole('heading', { name: 'Owner Subscription Plans' })).toBeVisible();
  await expect(page.getByText('Lite')).toBeVisible();
  await expect(page.getByText('Starter')).toBeVisible();
  await expect(page.getByText('Growth')).toBeVisible();
  await expect(page.getByText('Pro')).toBeVisible();
  await expect(page.getByText('Large')).toBeVisible();
  await expect(page.getByText('Custom')).toBeVisible();
  await expect(page.getByText('₹1,199')).toBeVisible();
  await expect(page.getByText(/15-day ad-free trial/i)).toBeVisible();
  await expect(page.getByText(/exclude GST/i)).toBeVisible();
});

test('privacy page renders legal placeholders', async ({ page }) => {
  await page.goto('/privacy');
  await expect(
    page.getByRole('heading', { name: /Privacy Policy, Terms & Account Deletion/i }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Account Deletion' })).toBeVisible();
});
