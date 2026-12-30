import { expect, test } from '@playwright/test';

test.describe('Platform web admin panel', () => {
  test('gates admin panel behind A01 admin sign-in', async ({ page }) => {
    await page.route('**/api/v1/users/me', async (route) => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'UNAUTHORIZED', message: 'Unauthorized', request_id: 'req-1' },
        }),
      });
    });

    await page.route('**/api/v1/auth/password-sessions', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            access_token: 'tok-1',
            refresh_token: 'ref-1',
            user: {
              id: 'adm-1',
              phone: '+919000000001',
              full_name: 'Platform Admin',
              is_platform_admin: true,
            },
          },
        }),
      });
    });

    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Admin Sign-in' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Admin Control Panel' })).toHaveCount(0);

    await page.getByLabel('Phone number').fill('+919000000001');
    await page.getByLabel('Password').fill('demo@123');
    await page.getByRole('button', { name: 'Sign in as Admin' }).click();

    await expect(page.getByRole('heading', { name: 'Admin Control Panel' })).toBeVisible();
  });

  test('filters pending businesses and requires reason before verifying', async ({ page }) => {
    await page.route('**/api/v1/users/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            user: {
              id: 'adm-1',
              phone: '+919000000001',
              full_name: 'Platform Admin',
              is_platform_admin: true,
            },
          },
        }),
      });
    });

    await page.route('**/api/v1/admin/businesses*', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: [
              {
                id: 'biz-1',
                name: 'Shree Sai Mess',
                kind: 'mess',
                owner_user_id: 'usr-1',
                owner_name: 'Ramesh',
                owner_phone_masked: '+91XXXXXX3210',
                verification_status: 'pending',
                suspended: false,
                city: 'Pune',
                created_at: '2026-01-01T00:00:00.000Z',
                updated_at: '2026-01-01T00:00:00.000Z',
              },
            ],
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            id: 'biz-1',
            name: 'Shree Sai Mess',
            kind: 'mess',
            owner_user_id: 'usr-1',
            owner_name: 'Ramesh',
            owner_phone_masked: '+91XXXXXX3210',
            verification_status: 'verified',
            suspended: false,
            city: 'Pune',
            created_at: '2026-01-01T00:00:00.000Z',
            updated_at: '2026-01-02T00:00:00.000Z',
          },
        }),
      });
    });

    await page.goto('/admin/businesses');
    await expect(page.getByText('Shree Sai Mess')).toBeVisible();
    await page.getByRole('button', { name: 'Verify' }).click();
    await page
      .getByPlaceholder('Explain why this admin action is being taken')
      .fill('KYC verified');
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByText('Updated Shree Sai Mess.')).toBeVisible();
  });

  test('renders paginated audit logs table', async ({ page }) => {
    await page.route('**/api/v1/users/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            user: {
              id: 'adm-1',
              phone: '+919000000001',
              full_name: 'Platform Admin',
              is_platform_admin: true,
            },
          },
        }),
      });
    });

    await page.route('**/api/v1/admin/audit-logs*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              id: 'log-1',
              actor_id: 'admin-1',
              actor_label: 'Platform Admin',
              business_id: 'biz-1',
              action: 'business.verified',
              entity_type: 'business',
              entity_id: 'biz-1',
              changes: { verification_status: 'verified' },
              created_at: '2026-01-02T00:00:00.000Z',
            },
          ],
          meta: { next_cursor: null },
        }),
      });
    });

    await page.goto('/admin/audit-logs');
    await expect(page.getByText('business.verified')).toBeVisible();
    await expect(page.getByText('Platform Admin')).toBeVisible();
  });
});
