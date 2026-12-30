// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { expect, test } from '@playwright/test';
import { paths } from '@sathiya/core';
import { entries, shortFridayTemplate, TPL } from '@sathiya/core/fixtures';
import { ADMIN, admin, SID, YEAR_ID } from '../../scripts/seed';
import { loginAdmin, shot } from '../helpers';

const templateDoc = () => admin().db.doc(`${paths.templates(SID)}/${TPL.shortFriday}`);
const orphan = entries.find((e) => e.id === 'e-6c-4-7')!;
// A second orphan that stays, so the dashboard proves its entries loaded before the deleted one is checked.
const marker = { ...orphan, id: 'e-6c-4-20-e2e', period: 20 };
const entryDoc = (id: string) => admin().db.doc(`${paths.entries(SID, YEAR_ID)}/${id}`);

test.beforeAll(async () => {
  await templateDoc().update({ 'days.4': shortFridayTemplate.rows.slice(0, -3) });
  const { id, ...rest } = marker;
  await entryDoc(id).set(rest);
});

test.afterAll(async () => {
  const { id, ...rest } = orphan;
  await templateDoc().update({ 'days.4': shortFridayTemplate.days![4] });
  await entryDoc(id).set(rest);
  await entryDoc(marker.id).delete();
});

test('orphaned entry: follow Needs attention to the class, delete it, warning clears', async ({ page }) => {
  await loginAdmin(page, ADMIN.email, ADMIN.password);
  await page.locator('details', { hasText: '6C Friday P7 is outside the period template' }).locator('summary').click();
  const warning = page.getByRole('link', { name: /6C Friday P7 is outside the period template/ });
  await expect(warning).toBeVisible();
  await warning.click();

  await expect(page).toHaveURL(/\/admin\/timetable\/class\/c-6c#outside-template$/);
  const list = page.getByRole('region', { name: 'Outside the period template' });
  await expect(list).toBeInViewport();
  await expect(list).toContainText('Fri P7 · 6C · Science · Mrs. S. Gunasekara');
  await shot(page, 'orphan-list');

  await list.getByRole('button', { name: 'Delete Fri P7 Science' }).click();
  const confirm = page.getByRole('dialog', { name: 'Delete this lesson?' });
  await expect(confirm).toContainText('Fri P7 · 6C · Science');
  await confirm.getByRole('button', { name: 'Delete' }).click();
  await expect(confirm).toBeHidden();
  await expect(list).toContainText('Fri P20');
  await expect(list).not.toContainText('Fri P7');

  await page.goto(`/s/${SID}/admin`);
  await page.locator('details', { hasText: '6C Friday P20 is outside the period template' }).locator('summary').click();
  await expect(page.getByRole('link', { name: /6C Friday P20 is outside the period template/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /6C Friday P7 is outside the period template/ })).toHaveCount(0);
});
