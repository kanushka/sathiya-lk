// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import * as Sentry from '@sentry/react';
import { useEffect } from 'react';
import { createBrowserRouter, createRoutesFromChildren, matchRoutes, useLocation, useNavigationType } from 'react-router-dom';

export function initSentry(env: ImportMetaEnv = import.meta.env): boolean {
  if (!env.VITE_SENTRY_DSN || env.VITE_USE_EMULATORS === 'true') return false;
  Sentry.init({
    dsn: env.VITE_SENTRY_DSN,
    environment: env.DEV ? 'development' : env.VITE_FIREBASE_ENV || 'production',
    release: env.VITE_SENTRY_RELEASE || undefined,
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    integrations: [
      Sentry.reactRouterV7BrowserTracingIntegration({ useEffect, useLocation, useNavigationType, createRoutesFromChildren, matchRoutes }),
      Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] }),
      Sentry.replayIntegration({ maskAllText: true, maskAllInputs: true, blockAllMedia: true }),
    ],
    tracesSampleRate: env.DEV ? 1.0 : 0.1,
    // Pages show student and teacher names: record only sessions that hit an error, fully masked.
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 1.0,
  });
  return true;
}

export const sentryCreateBrowserRouter = Sentry.wrapCreateBrowserRouterV7(createBrowserRouter);

export const reactErrorHandler = Sentry.reactErrorHandler;
