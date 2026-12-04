// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { expect, test } from '@playwright/test';
import { admin } from '../../scripts/seed';
import { clearRateLimits, idToken } from '../helpers';

async function resetPath(email: string): Promise<string> {
  const { db } = admin();
  let html = '';
  await expect
    .poll(async () => {
      const snap = await db.collection('mail').where('to', 'array-contains', email).get();
      html = (snap.docs[0]?.get('message.html') as string | undefined) ?? '';
      return html;
    })
    .toContain('/auth/action?');
  const href = html.match(/href="([^"]*\/auth\/action\?[^"]+)"/)?.[1];
  if (!href) throw new Error('no reset link in the mail');
  const url = new URL(href.replaceAll('&amp;', '&'));
  return `${url.pathname}${url.search}`;
}

test.beforeAll(clearRateLimits);

test('forgot password on the login page emails a reset link that sets a new password', async ({ page }) => {
  const { auth } = admin();
  const email = `forgot-${Date.now()}@example.com`;
  await auth.createUser({ email, password: 'old-pass-1', emailVerified: true });

  await page.goto('/login');
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await expect(page.getByText('Enter your email above first.')).toBeVisible();

  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await expect(page.getByText("If an account exists, we've sent a link.")).toBeVisible();

  await page.goto(await resetPath(email));
  await expect(page.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
  await page.getByLabel('New password', { exact: true }).fill('new-pass-1');
  await page.getByLabel('Confirm new password').fill('new-pass-1');
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByRole('heading', { name: 'Password changed' })).toBeVisible();

  await expect(idToken(email, 'new-pass-1')).resolves.toBeTruthy();
  await expect(idToken(email, 'old-pass-1')).rejects.toThrow(/INVALID/);
});

test('forgot password for an unknown address answers the same and sends nothing', async ({ page }) => {
  const { db } = admin();
  const email = `nobody-${Date.now()}@example.com`;
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await expect(page.getByText("If an account exists, we've sent a link.")).toBeVisible();
  expect((await db.collection('mail').where('to', 'array-contains', email).get()).empty).toBe(true);
});
