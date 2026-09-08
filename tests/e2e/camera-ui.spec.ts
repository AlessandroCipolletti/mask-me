import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	page.on('pageerror', (error) => console.error('Browser page error:', error.message));
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'mediaDevices', {
			value: {
				getUserMedia: async () => new MediaStream()
			}
		});
	});
	await page.goto('/');
});

test('shows the focused character controls', async ({ page }) => {
	await expect(page.getByLabel('Character controls')).toBeVisible();
	await expect(page.getByPlaceholder(/cute orange cartoon cat/i)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Import ZIP' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Generate' })).toBeDisabled();
	await page.getByPlaceholder(/cute orange cartoon cat/i).fill('A friendly robot');
	await expect(page.getByRole('button', { name: 'Generate' })).toBeEnabled();
});
