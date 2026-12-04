// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { expect, test } from '@playwright/test';
import { T } from '@sathiya/core/fixtures';
import { ADMIN, SID } from '../../scripts/seed';
import { loginAdmin, shot } from '../helpers';

test('admin prints a teacher timetable from the teacher view', async ({ page, context }) => {
  await context.addInitScript(() => {
    window.print = () => undefined;
  });
  await loginAdmin(page, ADMIN.email, ADMIN.password);
  await page.goto(`/s/${SID}/admin/timetable/teacher/${T.perera}`);

  const [sheet] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Print' }).click()]);
  await expect(sheet).toHaveURL(new RegExp(`/s/${SID}/admin/print/teacher/${T.perera}\\?year=[^&]+&auto=1$`));
  await expect(sheet.getByText('N. Perera').first()).toBeVisible();
  await expect(sheet.getByText('SCC024').first()).toBeVisible();
  await shot(sheet, 'print-teacher');

  await sheet.goto(`/s/${SID}/admin/print/teacher/t-nobody`);
  await expect(sheet.getByText('Teacher not found')).toBeVisible();
});
