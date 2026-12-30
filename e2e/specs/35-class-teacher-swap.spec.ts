// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { expect, test } from '@playwright/test';
import { paths, type DayIndex, type Entry } from '@sathiya/core';
import { C, entry, G, S, T, TPL } from '@sathiya/core/fixtures';
import { admin, SID } from '../../scripts/seed';
import { clearRateLimits, clearSubjects, freshSchoolAdmin, loginAdmin, pick, shot } from '../helpers';

const c1b = 'c-1b';
const DAYS: DayIndex[] = [0, 1, 2, 3, 4];

async function primarySchool() {
  const { db } = admin();
  const school = await freshSchoolAdmin('swap');
  await clearSubjects(school.sid);
  const batch = db.batch();
  for (const col of [paths.teachers, paths.subjects, paths.templates, paths.grades]) {
    for (const doc of (await db.collection(col(SID)).get()).docs) batch.set(db.doc(`${col(school.sid)}/${doc.id}`), doc.data());
  }
  batch.set(db.doc(`${paths.classes(school.sid)}/${C.c1a}`), { gradeId: G.g1, name: '1A', classTeacherId: T.wickramasinghe, templateId: TPL.primary });
  batch.set(db.doc(`${paths.classes(school.sid)}/${c1b}`), { gradeId: G.g1, name: '1B', classTeacherId: T.kumari, templateId: TPL.primary });
  const yearId = (await db.doc(`schools/${school.sid}`).get()).get('activeYearId') as string;
  for (const [classId, teacherId] of [[C.c1a, T.wickramasinghe], [c1b, T.kumari]] as const) {
    for (const day of DAYS) {
      const { id, ...rest } = entry(`${classId}-${day}`, day, 1, [classId], [[S.maths, teacherId]]);
      batch.set(db.doc(`${paths.entries(school.sid, yearId)}/${id}`), rest);
    }
  }
  await batch.commit();
  const holders = async (classId: string) => {
    const list = (await db.collection(paths.entries(school.sid, yearId)).get()).docs.map((d) => d.data() as Entry);
    return list.filter((e) => e.classIds[0] === classId).map((e) => e.lessons[0]!.teacherId);
  };
  return { ...school, holders };
}

test.beforeAll(clearRateLimits);

test('admin swaps two primary class teachers, then removes one', async ({ page }) => {
  const school = await primarySchool();
  await loginAdmin(page, school.email, school.password);
  await page.goto(`/s/${school.sid}/admin/grades`);
  const card = (name: string) => page.getByTestId('class-card').filter({ has: page.getByText(name, { exact: true }) });

  await pick(card('1A'), /^Class teacher/, /Kumari/);
  const swap = page.getByRole('dialog', { name: 'Swap the class teachers of 1A and 1B?' });
  await expect(swap.getByText(/5 lessons go to/)).toHaveCount(2);
  await shot(page, 'class-teacher-swap');
  await swap.getByRole('button', { name: 'Swap', exact: true }).click();
  await expect(swap).toBeHidden();
  await expect(card('1A').getByRole('combobox', { name: /^Class teacher/ })).toContainText('Kumari');
  await expect(card('1B').getByRole('combobox', { name: /^Class teacher/ })).toContainText('Wickramasinghe');
  expect(await school.holders(C.c1a)).toEqual(Array(5).fill(T.kumari));
  expect(await school.holders(c1b)).toEqual(Array(5).fill(T.wickramasinghe));

  await pick(card('1A'), /^Class teacher/, 'Not assigned');
  const remove = page.getByRole('dialog', { name: 'Remove the class teacher of 1A?' });
  await expect(remove.getByText('5 lessons stay in the timetable with no teacher.')).toBeVisible();
  await remove.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(remove).toBeHidden();
  expect(await school.holders(C.c1a)).toEqual(Array(5).fill(null));
  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByText('Classes and staffing').click();
  await pick(card('1A'), /^Class teacher/, /Wickramasinghe/);
  await expect(page.getByRole('dialog', { name: 'Change the class teacher of 1A?' })).toBeVisible();
  await shot(page, 'class-teacher-move-phone');
});
