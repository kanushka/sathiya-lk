// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/app'],
    coverage: {
      provider: 'v8',
      include: ['apps/app/src/**/*.{ts,tsx}', 'packages/*/src/**/*.ts'],
      exclude: ['**/*.test.*', '**/test/**', '**/*.d.ts', 'apps/app/src/main.tsx'],
      reporter: ['text-summary', 'html', 'json-summary'],
    },
  },
});
