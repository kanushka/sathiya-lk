// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { expect, test } from '@playwright/test';
import { paths, type TeacherSnapshot } from '@sathiya/core';
import { C, entry, S, T, teachers } from '@sathiya/core/fixtures';
import { admin, SID } from '../../scripts/seed';
import { clearRateLimits, clearSubjects, freshSchoolAdmin, loginAdmin, shot } from '../helpers';

const STAFF = [T.wickramasinghe, T.perera, T.kumara, T.rizan];

async function transferSchool() {
  const { db } = admin();
  const school = await freshSchoolAdmin('transfer', { staffPrefix: 'SCC' });
  await clearSubjects(school.sid);
  const batch = db.batch();
  for (const col of [paths.subjects, paths.templates, paths.grades, paths.classes]) {
    for (const doc of (await db.collection(col(SID)).get()).docs) {
      const { classTeacherId, ...data } = doc.data();
      batch.set(db.doc(`${col(school.sid)}/${doc.id}`), STAFF.includes(classTeacherId) ? { ...data, classTeacherId } : data);
    }
  }
  STAFF.forEach((id, i) => {
    const { id: _, ...data } = teachers.find((t) => t.id === id)!;
    batch.set(db.doc(`${paths.teachers(school.sid)}/${id}`), { ...data, staffId: `SCC00${i + 1}` });
  });
  const yearId = (await db.doc(`schools/${school.sid}`).get()).get('activeYearId') as string;
  for (const { id, ...data } of [
    entry('mon', 0, 1, [C.c6b], [[S.maths, T.perera]]),
    entry('tue', 1, 2, [C.c6a], [[S.science, T.perera]]),
    entry('busy', 1, 2, [C.c6b], [[S.health, T.kumara]]),
  ]) batch.set(db.doc(`${paths.entries(school.sid, yearId)}/${id}`), data);
  await batch.commit();
  const staffIds = async () => Object.fromEntries((await db.collection(paths.teachers(school.sid)).get()).docs.map((d) => [d.get('name') as string, d.get('staffId') as string]));
  return { ...school, db, yearId, staffIds };
}

test.beforeAll(clearRateLimits);

test('admin adds a replacement, transfers a teacher, closes a gap and publishes', async ({ page }) => {
  const school = await transferSchool();
  await loginAdmin(page, school.email, school.password);
  await page.goto(`/s/${school.sid}/admin/teachers`);
  const row = (name: string) => page.getByRole('row').filter({ hasText: name });

  await page.getByRole('button', { name: '+ Add teacher' }).click();
  const add = page.getByRole('dialog', { name: 'Add teacher' });
  await add.getByLabel('Name in English').fill('H. Jayasuriya');
  await add.getByRole('button', { name: '6', exact: true }).click();
  await add.getByRole('button', { name: 'Save teacher' }).click();
  await expect(row('H. Jayasuriya')).toContainText('SCC005');
  await expect(page.getByRole('button', { name: 'Move staff IDs up' })).toHaveCount(0);

  await row('N. Perera').getByRole('button', { name: /^More actions for / }).click();
  await page.getByRole('menuitem', { name: 'Transferred' }).click();
  const dialog = page.getByRole('dialog', { name: 'Mrs. N. Perera is leaving' });
  await expect(dialog.getByText('Who takes the 2 lessons and class 6B?')).toBeVisible();
  await shot(page, 'teacher-transfer');
  await dialog.getByText('Another teacher').click();
  const choose = async (name: RegExp) => {
    await dialog.getByRole('button', { name: /^Teacher who takes the lessons/ }).click();
    await page.getByRole('option', { name }).click();
  };
  await choose(/S. Kumara/);
  await expect(dialog.getByText('1 lesson stays without a teacher. Mr. S. Kumara is busy then:')).toBeVisible();
  await expect(dialog.getByText('Mr. S. Kumara does not teach Mathematics.')).toBeVisible();
  await shot(page, 'teacher-transfer-warnings');
  await choose(/H. Jayasuriya/);
  await expect(dialog.getByText('H. Jayasuriya gets 2 lessons and becomes class teacher of 6B.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Remove teacher' }).click();
  await expect(dialog).toBeHidden();
  await expect(row('N. Perera')).toHaveCount(0);
  await expect(row('H. Jayasuriya')).toContainText('SCC004');
  await expect(row('H. Jayasuriya')).toContainText('6B');
  expect(await school.staffIds()).toEqual({ 'S. Wickramasinghe': 'SCC001', 'S. Kumara': 'SCC002', 'A. Rizan': 'SCC003', 'H. Jayasuriya': 'SCC004' });

  await row('S. Wickramasinghe').getByRole('button', { name: /^More actions for / }).click();
  await page.getByRole('menuitem', { name: 'Transferred' }).click();
  const second = page.getByRole('dialog', { name: 'Mrs. S. Wickramasinghe is leaving' });
  await second.getByText('Move staff IDs up').click();
  await second.getByRole('button', { name: 'Remove teacher' }).click();
  await expect(second).toBeHidden();
  await expect(page.getByText('1 unused staff ID')).toBeVisible();
  await shot(page, 'staff-id-gap');
  await page.getByRole('button', { name: 'Move staff IDs up' }).click();
  const move = page.getByRole('dialog', { name: 'Move staff IDs up' });
  await expect(move.getByRole('listitem')).toHaveCount(3);
  await shot(page, 'staff-id-move');
  await move.getByRole('button', { name: 'Move 3 IDs' }).click();
  await expect(move).toBeHidden();
  await expect(page.getByText('1 unused staff ID')).toBeHidden();
  await expect(row('H. Jayasuriya')).toContainText('SCC003');

  await page.goto(`/s/${school.sid}/admin`);
  await page.getByRole('button', { name: 'Publish to teachers' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText(/Published: \d+ classes, \d+ teachers/)).toBeVisible();
  const published = (await school.db.collection(paths.publishedTeachers(school.sid, school.yearId)).get()).docs.map((d) => d.data() as TeacherSnapshot);
  const cells = published.map((t) => [t.staffId, t.cells.length]);
  expect(cells).toContainEqual(['SCC003', 2]);
  expect(JSON.stringify(published)).not.toContain('N. Perera');

  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`/s/${school.sid}/admin/teachers`);
  await page.getByRole('button', { name: 'Edit H. Jayasuriya' }).click();
  await page.getByRole('button', { name: 'More actions for this teacher' }).click();
  await page.getByRole('menuitem', { name: 'Transferred' }).click();
  await expect(page.getByRole('dialog', { name: 'H. Jayasuriya is leaving' }).getByText('Who takes the 2 lessons and class 6B?')).toBeVisible();
  await shot(page, 'teacher-transfer-phone');
});
