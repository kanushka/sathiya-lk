// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { expect, test } from '@playwright/test';
import { freshSchoolAdmin, loginAdmin, pick, shot } from '../helpers';

test('new school setup: subjects, grade plan and period templates', async ({ page }) => {
  const admin = await freshSchoolAdmin('setup');
  await loginAdmin(page, admin.email, admin.password);

  await page.getByRole('link', { name: 'Subjects' }).click();
  const names = page.getByRole('textbox', { name: /^English name of / });
  await expect(names).toHaveCount(60);
  await page.getByRole('button', { name: 'Load standard Sri Lankan list' }).click();
  await expect(page.getByText('32 subjects added')).toBeVisible();
  await expect(names).toHaveCount(92);

  await page.getByRole('button', { name: '+ Add subject' }).first().click();
  const add = page.getByRole('dialog', { name: 'Add subject' });
  await add.getByLabel('Name in English').fill('Chess');
  await add.getByLabel('Name in Sinhala').fill('චෙස්');
  await expect(add.getByLabel('Short name')).toHaveValue('Che');
  await add.getByRole('button', { name: 'Add subject' }).click();
  await expect(page.getByRole('textbox', { name: 'English name of Chess' })).toHaveValue('Chess');
  await expect(names).toHaveCount(93);
  await shot(page, 'admin-subjects');

  await page.getByRole('link', { name: 'Grades & classes' }).click();
  await page.getByRole('button', { name: '+ Add grade' }).first().click();
  const grade = page.getByRole('dialog', { name: 'Add grade' });
  await pick(grade, 'Grade', 'Grade 6');
  await grade.getByRole('button', { name: 'Add grade' }).click();
  await expect(page.getByRole('heading', { name: 'Grade 6 settings' })).toBeVisible();
  await page.getByRole('button', { name: '+ Add class 6A' }).click();
  const suggest = page.getByRole('dialog', { name: 'Suggested subjects for Grade 6' });
  await expect(suggest.getByText('40 / 40')).toBeVisible();
  await shot(page, 'admin-suggested-subjects');
  await suggest.getByRole('button', { name: 'Use these subjects' }).click();
  await expect(page.getByText('Subjects added to Grade 6.')).toBeVisible();
  await expect(suggest).toBeHidden();
  await expect(page.getByText('6A', { exact: true })).toBeVisible();
  await expect(page.getByText(/40 \/ 40 periods in the week/)).toBeVisible();
  const maths = page.getByRole('spinbutton', { name: 'Periods per week for Mathematics' });
  await expect(maths).toHaveValue('5');
  await maths.fill('6');
  await maths.blur();
  await pick(page, '+ Add subject', 'Chess');
  await expect(page.getByRole('spinbutton', { name: 'Periods per week for Chess' })).toBeVisible();
  await shot(page, 'admin-grades');

  await page.getByRole('link', { name: 'Period templates' }).click();
  await page.getByRole('button', { name: '+ New template' }).click();
  const tpl = page.getByRole('dialog', { name: 'New template' });
  await tpl.getByLabel('Name').fill('Exam week');
  await tpl.getByRole('button', { name: 'Create template' }).click();
  await page.getByRole('button', { name: /^Exam week 8 periods/ }).click();
  await expect(page.getByRole('textbox', { name: 'Template name' })).toHaveValue('Exam week');
  await page.getByRole('button', { name: '+ Period' }).click();
  await page.getByRole('button', { name: 'Save template' }).click();
  await expect(page.getByText('Template saved')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Exam week 9 periods/ })).toBeVisible();
  await shot(page, 'admin-templates');
});
