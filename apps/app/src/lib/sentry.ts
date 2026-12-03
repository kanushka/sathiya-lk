// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import * as Sentry from '@sentry/react';

export function initSentry(env: ImportMetaEnv = import.meta.env): boolean {
  if (!env.VITE_SENTRY_DSN || env.VITE_USE_EMULATORS === 'true') return false;
  Sentry.init({
    dsn: env.VITE_SENTRY_DSN,
    environment: env.VITE_FIREBASE_ENV || 'production',
    release: env.VITE_SENTRY_RELEASE || undefined,
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
  });
  return true;
}

export const reactErrorHandler = Sentry.reactErrorHandler;
