// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { expect, test } from '@playwright/test';
import { paths } from '@sathiya/core';
import { C } from '@sathiya/core/fixtures';
import { ADMIN, admin, SID } from '../../scripts/seed';
import { clearRateLimits, clearSubjects, freshSchoolAdmin, loginAdmin, shot } from '../helpers';

const KEEP_CLASSES: string[] = [C.c1a, C.c6a, C.c6b];

// The seed school is blocked on purpose (6C's plan does not fit its template), so copy its setup minus the blocked classes.
async function readySchool(): Promise<{ email: string; password: string; sid: string; yearId: string }> {
  const { db } = admin();
  const school = await freshSchoolAdmin('autofill');
  await clearSubjects(school.sid);
  const batch = db.batch();
  for (const col of [paths.teachers, paths.subjects, paths.templates, paths.grades, paths.classes]) {
    for (const doc of (await db.collection(col(SID)).get()).docs) {
      if (col === paths.classes && !KEEP_CLASSES.includes(doc.id)) continue;
      batch.set(db.doc(`${col(school.sid)}/${doc.id}`), doc.data());
    }
  }
  await batch.commit();
  const yearId = (await db.doc(`schools/${school.sid}`).get()).get('activeYearId') as string;
  return { ...school, yearId };
}

test.beforeAll(clearRateLimits);

test('the seed school shows what blocks auto-fill and links to the fix', async ({ page }) => {
  await loginAdmin(page, ADMIN.email, ADMIN.password);
  await page.goto(`/s/${SID}/admin/timetable/auto-fill`);
  await expect(page.getByText('1 problem is stopping auto-fill.')).toBeVisible();
  await expect(page.getByText(/6C needs 40 periods a week, but its template has only 39/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
  await page.getByRole('link', { name: 'Open Templates' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/s/${SID}/admin/templates`));
});

test('admin generates a timetable with auto-fill, previews it and saves', async ({ page }) => {
  test.setTimeout(120_000);
  const school = await readySchool();
  await loginAdmin(page, school.email, school.password);
  await page.goto(`/s/${school.sid}/admin/timetable/auto-fill`);

  await expect(page.getByRole('heading', { name: 'Ready to generate' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('radio', { name: /Fill around/ })).toBeChecked();
  await page.getByRole('button', { name: 'Generate timetable' }).click();

  await expect(page.getByRole('heading', { name: 'Preview' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/\d+ new lessons, 0 removed/)).toBeVisible();
  await page.getByRole('tab', { name: 'Classes' }).click();
  await shot(page, 'autofill-preview');

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(/Auto-fill saved \d+ lessons?\./)).toBeVisible({ timeout: 30_000 });

  const { db } = admin();
  const saved = await db.collection(paths.entries(school.sid, school.yearId)).count().get();
  expect(saved.data().count).toBeGreaterThan(0);
});
