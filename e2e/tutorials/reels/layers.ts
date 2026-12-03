// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import type { Lang, Text, Tutorial } from '../kit';

// A reel is 1080×1920: a text band, then the 1080×1080 recording. The brand and URL live on the end card.
// Instagram and TikTok cover about the top 270px and the bottom 390px, and phones crop about 100px from each side.
export const REEL = { width: 1080, height: 1920, videoTop: 590, videoHeight: 1080 };
const SAFE = { top: 270, bottom: 1530, side: 110 };

const TEAL = '#0E6B6A';
const TEAL_DARK = '#094E4D';
const SAFFRON = '#F2A541';
const CREAM = '#FBFAF7';
const FONT = `Inter,'Noto Sans Sinhala','Sinhala Sangam MN',system-ui,sans-serif`;
// Same families as the app and website.
const FONTS = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+Sinhala:wght@400;600;700;800&display=swap';
// The website's full logo (apps/web/src/components/Logo.astro), inverted for the teal background.
const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34"><rect x="1" y="1" width="32" height="32" rx="8" fill="${CREAM}"/><path d="M8 12h18M8 17h18M8 22h18M14 8v18M20 8v18" stroke="${TEAL}" stroke-width="1.6"/><rect x="20" y="17" width="6" height="5" fill="${SAFFRON}"/></svg>`;
const LOGO = `data:image/svg+xml;base64,${Buffer.from(MARK).toString('base64')}`;
const URL_TEXT = 'sathiya.kanushka.com';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&${({ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' })[c]};`);

const grid = `background-image:linear-gradient(rgba(251,250,247,.08) 2px,transparent 2px),linear-gradient(90deg,rgba(251,250,247,.08) 2px,transparent 2px);background-size:90px 90px`;
// The stacked lockup on teal from the Sathiya Screens canvas (Brand · Logo + name lockups).
const brand = (size: number) =>
  `<div style="display:flex;align-items:center;gap:${size * 0.23}px"><img src="${LOGO}" width="${size}" height="${size}"><div style="display:flex;flex-direction:column;gap:${size * 0.04}px;text-align:left"><span style="font-size:${size * 0.54}px;font-weight:800;letter-spacing:-0.02em;line-height:1;color:#FFFFFF">Sathiya</span><span style="font-size:${size * 0.35}px;font-weight:600;line-height:1.1;color:#CDE7E5">සතිය</span></div></div>`;

export interface Frame {
  kicker: Text;
  headline: Text;
}

function frame(f: Frame, lang: Lang): string {
  return `<div style="position:fixed;inset:0;background:${TEAL};${grid};font-family:${FONT};color:${CREAM}">
    <div style="position:absolute;left:0;right:0;top:${SAFE.top}px;height:${REEL.videoTop - SAFE.top}px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:20px;padding:0 ${SAFE.side}px">
      <div style="font-size:56px;font-weight:800;color:${SAFFRON};letter-spacing:.5px">${esc(f.kicker[lang])}</div>
      <div style="font-size:${lang === 'si' ? 66 : 74}px;font-weight:800;line-height:1.25;text-wrap:balance">${esc(f.headline[lang])}</div>
    </div>
    <div style="position:absolute;left:0;right:0;top:${REEL.videoTop}px;height:${REEL.videoHeight}px;background:${CREAM};box-shadow:0 0 0 6px ${SAFFRON}"></div>
  </div>`;
}

function endCard(cta: Text, lang: Lang): string {
  return `<div style="position:fixed;inset:0;background:${TEAL};${grid};font-family:${FONT};color:${CREAM}">
    <div style="position:absolute;left:0;right:0;top:${SAFE.top}px;height:${SAFE.bottom - SAFE.top}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:160px;text-align:center;padding:0 ${SAFE.side}px">
      ${brand(150)}
      <div style="display:flex;flex-direction:column;align-items:center;gap:60px">
        <div style="font-size:${lang === 'si' ? 52 : 58}px;font-weight:800;line-height:1.3;text-wrap:balance">${esc(cta[lang])}</div>
        <div style="font-size:52px;font-weight:800;background:${SAFFRON};color:${TEAL_DARK};padding:18px 40px;border-radius:22px">${URL_TEXT}</div>
      </div>
    </div>
  </div>`;
}

async function shoot(page: Page, html: string, path: string): Promise<void> {
  await page.setContent(`<!doctype html><html><head><link rel="stylesheet" href="${FONTS}"></head><body style="margin:0">${html}</body></html>`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path, scale: 'css' });
}

export interface Reel {
  frames: Frame[];
  end: { cta: Text };
}

// From `at`, ease over ZOOM_MS to `z`× centred on (cx, cy), in 1080×1080 recording coordinates.
export interface Zoom {
  at: number;
  z: number;
  cx: number;
  cy: number;
}

export interface Timeline {
  phases: number[];
  clicks: number[];
  whoosh: number[];
  chime: number[];
  zoom: Zoom[];
}

// Renders the text layers and writes reel.json next to the recording, for scripts/render-reels.mjs.
export async function writeReel(tut: Tutorial, reel: Reel, timeline: Timeline): Promise<void> {
  const page = await tut.page.context().newPage();
  await page.setViewportSize({ width: REEL.width, height: REEL.height });
  const layers: string[] = [];
  for (const [i, f] of reel.frames.entries()) {
    const file = `layer-${i}.png`;
    await shoot(page, frame(f, tut.lang), `${tut.dir}${file}`);
    layers.push(file);
  }
  await shoot(page, endCard(reel.end.cta, tut.lang), `${tut.dir}end.png`);
  await page.close();
  writeFileSync(`${tut.dir}reel.json`, JSON.stringify({ ...REEL, layers, end: 'end.png', ...timeline }, null, 1));
}
