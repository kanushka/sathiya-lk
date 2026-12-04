// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { expect, test } from '@playwright/test';
import { admin } from '../../scripts/seed';
import { clearRateLimits, freshSchoolAdmin, loginAdmin } from '../helpers';

test.beforeAll(clearRateLimits);

test('admin invites a second admin, who gets access on sign-in, then removes them, and the last admin cannot be removed', async ({ page, browser }) => {
  const { auth, db } = admin();
  const school = await freshSchoolAdmin('admins');
  const second = { email: `second-${Date.now()}@example.com`, password: 'second-pass-1' };

  await loginAdmin(page, school.email, school.password);
  await page.goto(`/s/${school.sid}/admin/members`);
  await page.getByRole('button', { name: 'Invite admin' }).first().click();
  const invite = page.getByRole('dialog', { name: 'Invite an admin' });
  await invite.getByLabel('Email').fill(second.email);
  await invite.getByRole('button', { name: 'Send invite' }).click();
  await expect(page.getByText(`Invite sent to ${second.email}`)).toBeVisible();
  await expect(page.getByRole('main')).toContainText(second.email);

  const { uid } = await auth.createUser({ email: second.email, password: second.password, emailVerified: true });
  const context = await browser.newContext();
  try {
    await loginAdmin(await context.newPage(), second.email, second.password, new RegExp(`/s/${school.sid}/admin$`));
  } finally {
    await context.close();
  }

  await page.reload();
  const row = page.getByRole('row').filter({ hasText: second.email });
  await expect(row).toContainText('Admin');
  await row.getByRole('button', { name: 'Remove admin' }).click();
  const confirm = page.getByRole('dialog', { name: `Remove ${second.email} as admin?` });
  await confirm.getByRole('button', { name: 'Remove admin' }).click();
  await expect(page.getByText(`${second.email} is no longer an admin`)).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: second.email })).toHaveCount(0);
  expect((await db.doc(`schools/${school.sid}/members/${uid}`).get()).exists).toBe(false);

  await expect(page.getByRole('row').filter({ hasText: school.email }).getByRole('button', { name: 'Remove admin' })).toHaveCount(0);
});
