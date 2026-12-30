// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { expect, test, type Page } from '@playwright/test';
import { ADMIN, SID } from '../../scripts/seed';
import { loginAdmin, shot } from '../helpers';

const cell = (page: Page, day: string, n: number) => page.getByRole('button', { name: new RegExp(`^${day}, period ${n}, `) });
const bar = (page: Page) => page.getByRole('region', { name: 'Move lesson' });

async function startMove(page: Page, day: string, n: number) {
  await cell(page, day, n).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Move', exact: true }).click();
  await expect(bar(page)).toBeVisible();
}

test('class view: move a lesson to a free period, reload, then swap two lessons and undo', async ({ page }) => {
  await loginAdmin(page, ADMIN.email, ADMIN.password);
  await page.goto(`/s/${SID}/admin/timetable/class/c-6b`);

  await startMove(page, 'Monday', 1);
  await expect(bar(page)).toContainText('Mathematics · Mrs. N. Perera');
  await shot(page, 'move-lesson');
  await page.getByRole('button', { name: /^Friday, period 5, .*: move Mathematics here/ }).click();
  await expect(page.getByText('Mathematics moved to Friday, period 5.')).toBeVisible();
  await page.reload();
  await expect(cell(page, 'Friday', 5)).toHaveAccessibleName(/Maths Mrs\. N\. Perera$/);
  await expect(cell(page, 'Monday', 1)).toHaveAccessibleName(/empty, Add lesson$/);

  await startMove(page, 'Friday', 5);
  const target = page.getByRole('button', { name: /swap with Mathematics/ }).first();
  const [, day, n, was] = /^(\w+), period (\d), [^:]+:\d\d–[^:]+:\d\d: (.+), swap with/.exec((await target.getAttribute('aria-label'))!)!;
  await target.click();
  await expect(page.getByText(/ swapped\.$/)).toBeVisible();
  await expect(cell(page, day!, Number(n))).toHaveAccessibleName(/Maths/);
  await expect(cell(page, 'Friday', 5)).toHaveAccessibleName(new RegExp(was!.split(',')[0]!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Move undone.')).toBeVisible();
  await page.reload();
  await expect(cell(page, 'Friday', 5)).toHaveAccessibleName(/Maths/);
});

test('teacher view on a phone: move a lesson to another day', async ({ page }) => {
  await loginAdmin(page, ADMIN.email, ADMIN.password);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/s/${SID}/admin/timetable/teacher/t-perera`);
  await page.getByRole('radio', { name: /^Tuesday/ }).click();
  const first = page.getByRole('button', { name: /^Tuesday, period \d, .*6B/ }).first();
  await first.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Move', exact: true }).click();
  await expect(bar(page)).toBeVisible();
  await expect(page.getByRole('radio', { name: /^Friday/ })).toContainText('open');
  await shot(page, 'move-lesson-phone');
  await page.getByRole('radio', { name: /^Friday/ }).click();
  await page.getByRole('button', { name: /^Friday, period \d, .*: move Mathematics 6B here|^Friday, period \d, .*: move Science 6B here/ }).first().click();
  await expect(page.getByText(/6B moved to Friday, period \d\.$/)).toBeVisible();
});
