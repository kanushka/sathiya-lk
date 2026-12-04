// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { beforeEach, describe, expect, it, vi } from 'vitest';

const init = vi.fn();
vi.mock('@sentry/react', () => ({
  init,
  reactErrorHandler: vi.fn(),
  wrapCreateBrowserRouterV7: (f: unknown) => f,
  reactRouterV7BrowserTracingIntegration: vi.fn(() => ({ name: 'tracing' })),
  consoleLoggingIntegration: vi.fn(() => ({ name: 'logs' })),
  replayIntegration: vi.fn((o: unknown) => ({ name: 'replay', o })),
}));

const { initSentry } = await import('./sentry');

const env = (e: Partial<ImportMetaEnv>) => e as ImportMetaEnv;

describe('initSentry', () => {
  beforeEach(() => init.mockClear());

  it('stays off without a DSN', () => {
    expect(initSentry(env({}))).toBe(false);
    expect(init).not.toHaveBeenCalled();
  });

  it('stays off against the emulators', () => {
    expect(initSentry(env({ VITE_SENTRY_DSN: 'https://k@o.ingest.sentry.io/1', VITE_USE_EMULATORS: 'true' }))).toBe(false);
    expect(init).not.toHaveBeenCalled();
  });

  it('tags the environment and sends no PII', () => {
    expect(initSentry(env({ VITE_SENTRY_DSN: 'https://k@o.ingest.sentry.io/1', VITE_FIREBASE_ENV: 'staging' }))).toBe(true);
    expect(init).toHaveBeenCalledWith(
      expect.objectContaining({
        environment: 'staging',
        dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
      }),
    );
  });

  it('samples 10% of traces and replays only error sessions, fully masked', () => {
    initSentry(env({ VITE_SENTRY_DSN: 'https://k@o.ingest.sentry.io/1' }));
    expect(init).toHaveBeenCalledWith(
      expect.objectContaining({
        tracesSampleRate: 0.1,
        replaysSessionSampleRate: 0,
        replaysOnErrorSampleRate: 1.0,
        integrations: expect.arrayContaining([
          { name: 'replay', o: expect.objectContaining({ maskAllText: true, maskAllInputs: true, blockAllMedia: true }) },
        ]),
      }),
    );
  });

  it('never records Replay on auth-action pages, which carry reset codes in the URL', () => {
    const replayOptions = () => {
      const call = init.mock.calls.at(-1)![0] as { integrations: { name: string; o?: { beforeErrorSampling: () => boolean } }[] };
      return call.integrations.find((i) => i.name === 'replay')?.o;
    };
    window.history.pushState({}, '', '/auth/action?mode=resetPassword&oobCode=secret');
    initSentry(env({ VITE_SENTRY_DSN: 'https://k@o.ingest.sentry.io/1' }));
    expect(replayOptions()).toBeUndefined();

    window.history.pushState({}, '', '/login');
    initSentry(env({ VITE_SENTRY_DSN: 'https://k@o.ingest.sentry.io/1' }));
    const replay = replayOptions()!;
    expect(replay.beforeErrorSampling()).toBe(true);
    window.history.pushState({}, '', '/auth/action?oobCode=secret');
    expect(replay.beforeErrorSampling()).toBe(false);
    window.history.pushState({}, '', '/');
  });

  it('tags local dev as development and traces everything', () => {
    initSentry(env({ VITE_SENTRY_DSN: 'https://k@o.ingest.sentry.io/1', DEV: true }));
    expect(init).toHaveBeenCalledWith(expect.objectContaining({ environment: 'development', tracesSampleRate: 1.0 }));
  });

  it('defaults the environment to production', () => {
    initSentry(env({ VITE_SENTRY_DSN: 'https://k@o.ingest.sentry.io/1' }));
    expect(init).toHaveBeenCalledWith(expect.objectContaining({ environment: 'production' }));
  });
});
