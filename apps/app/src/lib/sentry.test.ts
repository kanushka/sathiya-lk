// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { beforeEach, describe, expect, it, vi } from 'vitest';

const init = vi.fn();
vi.mock('@sentry/react', () => ({ init, reactErrorHandler: vi.fn() }));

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

  it('defaults the environment to production', () => {
    initSentry(env({ VITE_SENTRY_DSN: 'https://k@o.ingest.sentry.io/1' }));
    expect(init).toHaveBeenCalledWith(expect.objectContaining({ environment: 'production' }));
  });
});
