// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { expect, type Locator } from '@playwright/test';
import { demoSchool, signIn } from '../demo';
import { test } from '../kit';
import { type Timeline, writeReel } from './layers';

test('auto-fill reel', async ({ page, lang, tutorial }) => {
  const tut = await tutorial('reel-autofill');
  const t = (k: string, v?: Record<string, string | number>) => tut.t('autofill', k, v);
  const { email } = await demoSchool('reel-autofill', lang, lang === 'si' ? '99960' : '99961', 'clean');
  await page.addInitScript(() => {
    window.print = () => undefined;
    window.open = (url?: string | URL) => {
      if (url) location.href = String(url);
      return null;
    };
  });
  await signIn(page, tut, email);
  await page.getByRole('link', { name: tut.t('shell', 'nav.byClass'), exact: true }).click();
  await expect(page.getByRole('link', { name: tut.t('timetable', 'autoFill'), exact: true })).toBeVisible();
  await page.waitForTimeout(1000);

  const tl: Timeline = { phases: [], clicks: [], whoosh: [], chime: [], zoom: [] };
  const px = 1080 / page.viewportSize()!.width;
  const zoom = (z: number, cx = 540, cy = 540) => tl.zoom.push({ at: tut.mark(), z, cx, cy });
  const zoomOn = async (target: Locator, z: number, top = false) => {
    const box = (await target.boundingBox())!;
    zoom(z, (box.x + box.width / 2) * px, top ? box.y * px + 540 / z - 30 : (box.y + box.height / 2) * px);
  };
  const click = async (target: Locator, z = 1.7, pause = 600) => {
    await target.waitFor({ timeout: 30_000 });
    await zoomOn(target, z);
    tl.clicks.push(tut.mark() + 1100);
    await tut.click(target, pause);
  };

  await tut.start(1536);
  tl.phases.push(tut.mark());
  zoom(1);
  await page.waitForTimeout(1600);

  await click(page.getByRole('link', { name: tut.t('timetable', 'autoFill'), exact: true }));
  await expect(page.getByText(t('ready.title'))).toBeVisible();
  await page.waitForTimeout(300);
  await click(page.getByRole('button', { name: t('continue'), exact: true }), 1.7, 300);
  tl.whoosh.push(tut.mark() + 1100);
  await click(page.getByRole('button', { name: t('options.run'), exact: true }), 1.7, 0);
  const generating = tut.mark();

  await expect(page.getByRole('heading', { name: t('preview.title') })).toBeVisible({ timeout: 30_000 });
  tut.cut(generating + 1200);
  tl.phases.push(tut.mark());
  tl.chime.push(tut.mark());
  zoom(1);
  await page.waitForTimeout(1000);
  await click(page.getByRole('tab', { name: t('preview.tab.classes') }), 1.5, 300);
  await zoomOn(page.getByRole('tabpanel'), 1.4, true);
  await page.waitForTimeout(3200);
  await click(page.getByRole('button', { name: t('preview.save'), exact: true }), 1.6, 0);
  await expect(page.getByText(tut.rx('autofill', 'preview.saved_other')).first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(900);

  const toPrint = tut.mark();
  await page.getByRole('link', { name: tut.t('shell', 'nav.byClass'), exact: true }).click();
  await page.getByRole('combobox', { name: tut.t('timetable', 'classView.classLabel') }).click();
  await page.getByRole('option', { name: tut.rx('timetable', 'classView.classOption', { grade: 6, name: '6A' }) }).click();
  await page.getByRole('main').getByRole('button', { name: tut.t('timetable', 'classView.print'), exact: true }).click();
  const sheetTitle = page.getByRole('heading', { name: tut.t('print', 'sheet.classTitle', { grade: 6, name: '6A' }) });
  await expect(sheetTitle).toBeVisible();
  await page.evaluate(() => {
    const w = document.documentElement.scrollWidth;
    if (w > innerWidth) document.documentElement.style.zoom = String((innerWidth - 32) / w);
  });
  await page.waitForTimeout(600);
  tut.cut(toPrint);
  tl.phases.push(tut.mark());
  tl.whoosh.push(tut.mark());
  zoom(1);
  await page.waitForTimeout(1800);
  await zoomOn(sheetTitle, 1.6);
  await page.waitForTimeout(2000);
  zoom(1);
  await page.waitForTimeout(1200);
  await tut.finish();

  await writeReel(tut, {
    frames: [
      {
        kicker: { en: 'Timetable 2027', si: '2027 කාලසටහන' },
        headline: { en: '4 empty classes. One click.', si: 'හිස් පන්ති 4ක්. එක ක්ලික් එකක්.' },
      },
      {
        kicker: { en: 'Auto-fill', si: 'ස්වයංක්‍රීයව පිරවීම' },
        headline: { en: 'Full in seconds.', si: 'තත්පර කිහිපයකින් සම්පූර්ණයි.' },
      },
      {
        kicker: { en: 'Print', si: 'මුද්‍රණය' },
        headline: { en: 'A4 sheet, ready to print.', si: 'A4 පත්‍රිකාව මුද්‍රණයට සූදානම්.' },
      },
    ],
    footer: { en: 'Free for Sri Lankan schools', si: 'ශ්‍රී ලාංකීය පාසල් සඳහා නොමිලේ' },
    end: {
      title: { en: 'Free timetable app for Sri Lankan schools', si: 'ශ්‍රී ලාංකීය පාසල් සඳහා නොමිලේ කාලසටහන් යෙදුම' },
      sub: {
        en: 'Auto-fill · A4 printouts · Every teacher’s week on their phone',
        si: 'ස්වයංක්‍රීය පිරවීම · A4 මුද්‍රණ · ගුරුවරුන්ට තම සතිය දුරකථනයෙන්',
      },
      cta: { en: 'Register your school today', si: 'ඔබේ පාසල අදම ලියාපදිංචි කරන්න' },
    },
  }, tl);
});
