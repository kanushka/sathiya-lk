// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import * as Sentry from '@sentry/react';
import { useEffect } from 'react';
import { createBrowserRouter, createRoutesFromChildren, matchRoutes, useLocation, useNavigationType } from 'react-router-dom';

// Firebase auth-action links carry a live reset code in the query string, and Replay records page URLs unmasked.
const AUTH_ACTION_PATH = '/auth/action';

function onAuthAction(): boolean {
  return window.location.pathname.startsWith(AUTH_ACTION_PATH);
}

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
      ...(onAuthAction()
        ? []
        : [
            Sentry.replayIntegration({
              maskAllText: true,
              maskAllInputs: true,
              blockAllMedia: true,
              beforeErrorSampling: () => !onAuthAction(),
            }),
          ]),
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
