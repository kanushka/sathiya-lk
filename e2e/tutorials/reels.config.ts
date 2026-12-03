// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { defineConfig, devices } from '@playwright/test';
import base from '../playwright.config';
import type { Lang } from './kit';

const square = { ...devices['Desktop Chrome'], viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1.5 };

export default defineConfig<{ lang: Lang }>({
  ...base,
  testDir: './reels',
  testMatch: '*.reel.ts',
  globalSetup: '../global-setup.ts',
  timeout: 300_000,
  reporter: 'list',
  use: { ...base.use, ...square, trace: 'off', screenshot: 'off' },
  projects: [
    { name: 'si', use: { ...square, lang: 'si' } },
    { name: 'en', use: { ...square, lang: 'en' } },
  ],
});
