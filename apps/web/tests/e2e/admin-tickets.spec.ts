import { expect, test } from '@playwright/test';

test.describe('Platform admin A09 support tickets', () => {
  test('lists platform tickets and resolves a ticket', async ({ page }) => {
    await page.route('**/api/v1/tickets*', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: [
              {
                id: 'tk-1',
                business_id: null,
                category: 'billing',
                subject: 'Invoice question',
                body: 'Need help with subscription invoice.',
                status: 'open',
                created_at: '2026-01-01T00:00:00.000Z',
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
          data: { id: 'tk-1', status: 'resolved' },
        }),
      });
    });

    await page.goto('/admin/tickets');
    await expect(page.getByText('Invoice question')).toBeVisible();
    await page.getByRole('button', { name: 'Resolve' }).click();
    await expect(page.getByText('Ticket marked resolved.')).toBeVisible();
  });
});
