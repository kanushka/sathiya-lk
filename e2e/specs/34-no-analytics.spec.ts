// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { expect, test } from '@playwright/test';
import { ADMIN } from '../../scripts/seed';
import { loginAdmin } from '../helpers';

const analyticsHost = /googletagmanager\.com|google-analytics\.com|analytics\.google\.com|firebase\.googleapis\.com\/v1alpha\/projects\/-\/apps\/.*\/webConfig/;

test('e2e runs never load analytics or ask for consent', async ({ page }) => {
  const hits: string[] = [];
  page.on('request', (req) => {
    if (analyticsHost.test(req.url())) hits.push(req.url());
  });

  await page.goto('/login');
  await loginAdmin(page, ADMIN.email, ADMIN.password);
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();

  await expect(page.getByRole('region', { name: 'Analytics consent' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Analytics settings' })).toHaveCount(0);
  expect(await page.evaluate(() => 'gtag' in window || 'dataLayer' in window)).toBe(false);
  expect(hits).toEqual([]);
});
