// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { expect, test } from '@playwright/test';
import { SUPER } from '../../scripts/seed';
import { clearRateLimits, freshSchoolAdmin, loginAdmin, shot } from '../helpers';

test.beforeAll(clearRateLimits);

test('admin requests a new school name, super admin approves it and the profile shows it', async ({ page, browser }) => {
  const school = await freshSchoolAdmin('rename');
  const newName = `Renamed ${Date.now()} College`;

  await loginAdmin(page, school.email, school.password);
  await page.goto(`/s/${school.sid}/admin/profile`);
  await page.getByRole('button', { name: 'Request a name change' }).click();
  const dialog = page.getByRole('dialog', { name: 'Request a name change' });
  await expect(dialog.getByRole('button', { name: 'Send request' })).toBeDisabled();
  await dialog.getByLabel('New name in English').fill(newName);
  await dialog.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('Name change request sent')).toBeVisible();
  await expect(page.getByText('Waiting for name change approval')).toBeVisible();
  await expect(page.locator('input[lang="en"]').first()).toHaveValue('rename School');

  const context = await browser.newContext();
  try {
    const sup = await context.newPage();
    await loginAdmin(sup, SUPER.email, SUPER.password, /\/super$/);
    await sup.goto(`/super/schools/${school.sid}`);
    const section = sup.getByRole('region', { name: 'Name change' });
    await expect(section).toContainText(newName);
    await section.getByRole('button', { name: 'Approve new name' }).click();
    await expect(sup.getByText('New name approved. The school admin was emailed.')).toBeVisible();
    await shot(sup, 'super-name-change-approved');
  } finally {
    await context.close();
  }

  await page.reload();
  await expect(page.locator('input[lang="en"]').first()).toHaveValue(newName);
  await expect(page.getByText('Waiting for name change approval')).toHaveCount(0);
});
