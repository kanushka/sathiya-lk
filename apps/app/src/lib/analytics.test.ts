// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ga = vi.hoisted(() => ({
  isSupported: vi.fn(async () => true),
  setConsent: vi.fn(),
  getAnalytics: vi.fn(() => ({ id: 'analytics' })),
  setAnalyticsCollectionEnabled: vi.fn(),
  logEvent: vi.fn(),
}));

vi.mock('firebase/analytics', () => ga);
vi.mock('./firebase', () => ({ app: { name: 'app' } }));

import {
  CONSENT_KEY,
  analyticsAllowed,
  initAnalytics,
  logSignUp,
  readConsent,
  reopenConsent,
  resetAnalyticsForTests,
  setConsent,
  useConsentPrompt,
} from './analytics';

const flush = () => new Promise((r) => setTimeout(r, 0));

function stubProd() {
  vi.stubEnv('PROD', true);
  vi.stubEnv('VITE_FIREBASE_ENV', '');
  vi.stubEnv('VITE_USE_EMULATORS', '');
}

beforeEach(() => {
  resetAnalyticsForTests();
  Object.values(ga).forEach((f) => f.mockClear());
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('analyticsAllowed', () => {
  const prod = { PROD: true };

  it('allows a production build on the production project', () => {
    expect(analyticsAllowed(prod, {})).toBe(true);
  });

  it('blocks dev builds', () => {
    expect(analyticsAllowed({ PROD: false }, {})).toBe(false);
  });

  it('blocks the staging project', () => {
    expect(analyticsAllowed({ ...prod, VITE_FIREBASE_ENV: 'staging' }, {})).toBe(false);
  });

  it('blocks emulator builds, which is how e2e builds the app', () => {
    expect(analyticsAllowed({ ...prod, VITE_USE_EMULATORS: 'true' }, {})).toBe(false);
  });

  it('blocks the auth-action page, whose URL carries a reset code', () => {
    expect(analyticsAllowed(prod, {}, '/auth/action')).toBe(false);
    expect(analyticsAllowed(prod, {}, '/AUTH/Action')).toBe(false);
    expect(analyticsAllowed(prod, {}, '/auth/%61ction')).toBe(false);
    expect(analyticsAllowed(prod, {}, '//auth//action')).toBe(false);
    expect(analyticsAllowed(prod, {}, '/auth/action%E0')).toBe(false);
    expect(analyticsAllowed(prod, {}, '/login')).toBe(true);
  });

  it('blocks automated browsers', () => {
    expect(analyticsAllowed(prod, { webdriver: true })).toBe(false);
  });
});

describe('initAnalytics', () => {
  it('does nothing without consent', async () => {
    stubProd();
    expect(await initAnalytics()).toBeNull();
    expect(ga.getAnalytics).not.toHaveBeenCalled();
  });

  it('does nothing after a denial', async () => {
    stubProd();
    localStorage.setItem(CONSENT_KEY, 'denied');
    expect(await initAnalytics()).toBeNull();
    expect(ga.getAnalytics).not.toHaveBeenCalled();
  });

  it('does nothing outside production even with consent', async () => {
    localStorage.setItem(CONSENT_KEY, 'granted');
    expect(await initAnalytics()).toBeNull();
    vi.stubEnv('PROD', true);
    vi.stubEnv('VITE_USE_EMULATORS', 'true');
    expect(await initAnalytics()).toBeNull();
    expect(ga.getAnalytics).not.toHaveBeenCalled();
  });

  it('does nothing when the browser does not support analytics', async () => {
    stubProd();
    localStorage.setItem(CONSENT_KEY, 'granted');
    ga.isSupported.mockResolvedValueOnce(false);
    expect(await initAnalytics()).toBeNull();
    expect(ga.getAnalytics).not.toHaveBeenCalled();
  });

  it('sets consent before starting and enables collection once', async () => {
    stubProd();
    localStorage.setItem(CONSENT_KEY, 'granted');
    expect(await initAnalytics()).toEqual({ id: 'analytics' });
    await initAnalytics();
    expect(ga.getAnalytics).toHaveBeenCalledTimes(1);
    expect(ga.setConsent).toHaveBeenCalledWith(expect.objectContaining({ analytics_storage: 'granted', ad_storage: 'denied' }));
    expect(ga.setConsent.mock.invocationCallOrder[0]).toBeLessThan(ga.getAnalytics.mock.invocationCallOrder[0]!);
    expect(ga.setAnalyticsCollectionEnabled).toHaveBeenCalledWith({ id: 'analytics' }, true);
  });
});

describe('setConsent', () => {
  it('remembers the choice', () => {
    setConsent('denied');
    expect(localStorage.getItem(CONSENT_KEY)).toBe('denied');
    expect(readConsent()).toBe('denied');
  });

  it('starts analytics when allowed', async () => {
    stubProd();
    setConsent('granted');
    await flush();
    expect(ga.getAnalytics).toHaveBeenCalledTimes(1);
  });

  it('stops collection when denied later', async () => {
    stubProd();
    setConsent('granted');
    await flush();
    setConsent('denied');
    await flush();
    expect(ga.setConsent).toHaveBeenLastCalledWith({ analytics_storage: 'denied' });
    expect(ga.setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith({ id: 'analytics' }, false);
  });

  it('abandons a start when consent is withdrawn mid-way', async () => {
    stubProd();
    setConsent('granted');
    setConsent('denied');
    await flush();
    expect(ga.getAnalytics).not.toHaveBeenCalled();
    setConsent('granted');
    await flush();
    expect(ga.getAnalytics).toHaveBeenCalledTimes(1);
  });

  it('clears a stored grant when a denial cannot be saved', () => {
    localStorage.setItem(CONSENT_KEY, 'granted');
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    setConsent('denied');
    set.mockRestore();
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
    expect(readConsent()).toBe('denied');
  });

  it('follows a choice made in another tab', async () => {
    stubProd();
    setConsent('granted');
    await flush();
    localStorage.setItem(CONSENT_KEY, 'denied');
    window.dispatchEvent(new StorageEvent('storage', { key: CONSENT_KEY, newValue: 'denied' }));
    await flush();
    expect(readConsent()).toBe('denied');
    expect(ga.setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith({ id: 'analytics' }, false);
  });

  it('trusts stored consent over a stale storage event', async () => {
    stubProd();
    setConsent('granted');
    await flush();
    setConsent('denied');
    window.dispatchEvent(new StorageEvent('storage', { key: CONSENT_KEY, newValue: 'granted' }));
    await flush();
    expect(readConsent()).toBe('denied');
    expect(ga.setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith({ id: 'analytics' }, false);
  });

  it('never starts analytics outside production', async () => {
    setConsent('granted');
    await flush();
    expect(ga.getAnalytics).not.toHaveBeenCalled();
  });
});

describe('logSignUp', () => {
  it('logs sign_up once analytics runs', async () => {
    stubProd();
    setConsent('granted');
    await flush();
    logSignUp();
    await flush();
    expect(ga.logEvent).toHaveBeenCalledWith({ id: 'analytics' }, 'sign_up', { method: 'register_school' });
  });

  it('sends nothing after consent is withdrawn', async () => {
    stubProd();
    setConsent('granted');
    await flush();
    setConsent('denied');
    logSignUp();
    await flush();
    expect(ga.logEvent).not.toHaveBeenCalled();
  });

  it('sends nothing without consent', async () => {
    stubProd();
    logSignUp();
    await flush();
    expect(ga.logEvent).not.toHaveBeenCalled();
  });
});

describe('useConsentPrompt', () => {
  it('asks once in production until a choice is made, and again when reopened', () => {
    stubProd();
    const { result } = renderHook(() => useConsentPrompt());
    expect(result.current).toBe(true);
    act(() => setConsent('denied'));
    expect(result.current).toBe(false);
    act(() => reopenConsent());
    expect(result.current).toBe(true);
    act(() => setConsent('denied'));
    expect(result.current).toBe(false);
  });

  it('never asks where analytics cannot run', () => {
    const { result } = renderHook(() => useConsentPrompt());
    expect(result.current).toBe(false);
  });
});
