// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { paths, type Year } from '@sathiya/core';
import { C, entry, G, S, T, TPL } from '@sathiya/core/fixtures';
import { expect, test, type Page } from '@playwright/test';
import { admin, ADMIN, SID } from '../../scripts/seed';
import { loginAdmin, pick, shot, SHOTS } from '../helpers';

const templateOf = async (classId: string) => (await admin().db.doc(`${paths.classes(SID)}/${classId}`).get()).data()?.templateId as string;
const card = (page: Page, name: string) => page.getByTestId('class-card').filter({ has: page.getByText(name, { exact: true }) });

let entriesPath = '';

test.beforeAll(async () => {
  const { db } = admin();
  const years = await db.collection(paths.years(SID)).get();
  const latest = years.docs.map((d) => ({ id: d.id, label: (d.data() as Year).label })).sort((a, b) => b.label.localeCompare(a.label))[0]!.id;
  entriesPath = paths.entries(SID, latest);
  const col = db.collection(entriesPath);
  const old = await col.where('classIds', 'array-contains', C.c1a).get();
  const batch = db.batch();
  old.docs.forEach((d) => batch.delete(d.ref));
  batch.update(db.doc(`${paths.grades(SID)}/${G.g1}`), {
    plan: [
      { kind: 'subject', subjectId: S.sinhala, perWeek: 175, unit: 'minutes' },
      { kind: 'subject', subjectId: S.maths, perWeek: 125, unit: 'minutes' },
    ],
  });
  batch.update(db.doc(`${paths.classes(SID)}/${C.c1a}`), { templateId: TPL.primary });
  batch.set(db.doc(`${paths.classes(SID)}/c-1b`), { gradeId: G.g1, name: '1B', templateId: TPL.primary });
  for (const day of [0, 1, 2, 3, 4] as const) {
    for (const [period, subject] of [[1, S.sinhala], [5, S.maths]] as const) {
      const { id, ...data } = entry(`e-ct-${day}-${period}`, day, period, [C.c1a], [[subject, T.wickramasinghe]]);
      batch.set(col.doc(id), data);
    }
  }
  await batch.commit();
});

test('a teacher clash blocks one class but not the whole grade', async ({ page }) => {
  const { id, ...data } = entry('e-ct-1b', 0, 2, ['c-1b'], [[S.maths, T.wickramasinghe]]);
  const ref = admin().db.doc(`${entriesPath}/${id}`);
  await ref.set(data);
  await loginAdmin(page, ADMIN.email, ADMIN.password);
  await page.goto(`/s/${SID}/admin/grades`);
  await page.getByRole('button', { name: /^Grade 1\b/ }).click();
  await pick(card(page, '1A'), /^Period template/, /School default/);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Mrs. S. Wickramasinghe · Monday', { exact: false })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Change template' })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}template-clash.png` });
  await dialog.getByRole('radio', { name: 'All Grade 1 classes (1A, 1B)' }).click();
  await expect(dialog.getByRole('button', { name: 'Change template' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(await templateOf(C.c1a)).toBe(TPL.primary);
  await ref.delete();
});

test('changing a class template asks first and updates the class and teacher timetables', async ({ page }) => {
  await loginAdmin(page, ADMIN.email, ADMIN.password);
  await page.goto(`/s/${SID}/admin/timetable/class/${C.c1a}`);
  await expect(page.getByText('10:40–11:05').first()).toBeVisible();
  await shot(page, 'template-class-before');
  await page.goto(`/s/${SID}/admin/timetable/teacher/${T.wickramasinghe}`);
  await expect(page.getByText('10:40–11:05').first()).toBeVisible();
  await shot(page, 'template-teacher-before');

  await page.goto(`/s/${SID}/admin/grades`);
  await page.getByRole('button', { name: /^Grade 1\b/ }).click();
  await pick(card(page, '1A'), /^Period template/, /School default/);
  const dialog = page.getByRole('dialog', { name: 'Change the period template of 1A?' });
  await expect(dialog.getByRole('row', { name: 'Mathematics 2h 5m 3h 20m 2h 5m' })).toBeVisible();
  await expect(dialog.getByRole('row', { name: 'P5 10:40–11:05 10:50–11:30' })).toBeVisible();
  expect(await templateOf(C.c1a)).toBe(TPL.primary);
  await page.screenshot({ path: `${SHOTS}template-confirm.png` });

  await dialog.getByRole('radio', { name: 'All Grade 1 classes (1A, 1B)' }).click();
  await page.getByRole('dialog', { name: 'Change the period template of 1A, 1B?' }).getByRole('button', { name: 'Change template' }).click();
  await expect(page.getByText(/^Period template changed\./)).toBeVisible();
  expect([await templateOf(C.c1a), await templateOf('c-1b')]).toEqual([TPL.default, TPL.default]);

  await page.goto(`/s/${SID}/admin/timetable/class/${C.c1a}`);
  await expect(page.getByText('10:50–11:30').first()).toBeVisible();
  await expect(page.getByText('10:40–11:05')).toHaveCount(0);
  await shot(page, 'template-class-after');
  await page.goto(`/s/${SID}/admin/timetable/teacher/${T.wickramasinghe}`);
  await expect(page.getByText('10:50–11:30').first()).toBeVisible();
  await expect(page.getByText('10:40–11:05')).toHaveCount(0);
  await shot(page, 'template-teacher-after');
});

test('a template that does not fit the lessons is refused', async ({ page }) => {
  await loginAdmin(page, ADMIN.email, ADMIN.password);
  await page.goto(`/s/${SID}/admin/grades`);
  await page.getByRole('button', { name: /^Grade 6\b/ }).click();
  await pick(card(page, '6B'), /^Period template/, /Primary/);
  const dialog = page.getByRole('dialog', { name: /cannot use this template yet$/ });
  await expect(dialog.getByText(/do(es)? not fit in the new template\.$/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Change template' })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}template-blocked.png` });
  await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
  await expect(dialog).toBeHidden();
  expect(await templateOf(C.c6b)).toBe(TPL.default);
});
