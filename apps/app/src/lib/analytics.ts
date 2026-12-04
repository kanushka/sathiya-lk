// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import type { Analytics } from 'firebase/analytics';
import { useSyncExternalStore } from 'react';
import { app } from './firebase';

export const CONSENT_KEY = 'sathiya.consent';

export type Consent = 'granted' | 'denied';

export interface AnalyticsEnv {
  PROD?: boolean;
  VITE_FIREBASE_ENV?: string;
  VITE_USE_EMULATORS?: string;
}

// Firebase auth-action links carry a live reset code in the query string.
const PRIVATE_PATHS = ['/auth/action'];

function normalizePath(path: string): string {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    // Malformed escapes: match the raw path.
  }
  return decoded.toLowerCase().replace(/\/{2,}/g, '/');
}

export function analyticsAllowed(env: AnalyticsEnv, nav: { webdriver?: boolean } | undefined, path = ''): boolean {
  if (!env.PROD) return false;
  const normalized = normalizePath(path);
  if (PRIVATE_PATHS.some((p) => normalized.startsWith(p))) return false;
  if (env.VITE_FIREBASE_ENV === 'staging') return false;
  if (env.VITE_USE_EMULATORS === 'true') return false;
  if (nav?.webdriver) return false;
  return true;
}

export const analyticsEnabled = (): boolean =>
  analyticsAllowed(
    import.meta.env,
    typeof navigator === 'undefined' ? undefined : navigator,
    typeof location === 'undefined' ? '' : location.pathname,
  );

let memory: Consent | null = null;

const parse = (v: string | null): Consent | null => (v === 'granted' || v === 'denied' ? v : null);

export function readConsent(): Consent | null {
  if (memory) return memory;
  try {
    return parse(localStorage.getItem(CONSENT_KEY));
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
let reopened = false;
let opener: HTMLElement | null = null;

function notify() {
  listeners.forEach((l) => l());
}

let instance: Promise<Analytics | null> | null = null;

async function start(): Promise<Analytics | null> {
  const mod = await import('firebase/analytics');
  const supported = await mod.isSupported();
  if (!supported || readConsent() !== 'granted' || !analyticsEnabled()) {
    instance = null;
    return null;
  }
  mod.setConsent({
    analytics_storage: 'granted',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  });
  const analytics = mod.getAnalytics(app);
  mod.setAnalyticsCollectionEnabled(analytics, true);
  return analytics;
}

function toggle(on: boolean): void {
  void instance?.then(async (analytics) => {
    if (!analytics) return;
    const mod = await import('firebase/analytics');
    mod.setConsent({ analytics_storage: on ? 'granted' : 'denied' });
    mod.setAnalyticsCollectionEnabled(analytics, on);
  });
}

export function initAnalytics(): Promise<Analytics | null> {
  if (!analyticsEnabled() || readConsent() !== 'granted') return Promise.resolve(null);
  instance ??= start().catch(() => null);
  return instance;
}

export function setConsent(choice: Consent): void {
  memory = choice;
  try {
    localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    // A stale stored grant must not outlive a denial on reload.
    try {
      if (choice === 'denied') localStorage.removeItem(CONSENT_KEY);
    } catch {
      // Storage blocked: the choice lasts for this page view only.
    }
  }
  reopened = false;
  apply(choice);
  notify();
}

function apply(choice: Consent): void {
  if (instance) toggle(choice === 'granted');
  else if (choice === 'granted' && analyticsEnabled()) instance = start().catch(() => null);
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== CONSENT_KEY && e.key !== null) return;
    let choice: Consent | null;
    try {
      choice = parse(localStorage.getItem(CONSENT_KEY));
    } catch {
      return;
    }
    memory = choice;
    apply(choice ?? 'denied');
    notify();
  });
}

export function reopenConsent(from?: HTMLElement): void {
  opener = from ?? null;
  reopened = true;
  notify();
}

export function takeConsentOpener(): { reopened: boolean; opener: HTMLElement | null } {
  const el = opener;
  opener = null;
  return { reopened, opener: el };
}

export function logSignUp(): void {
  if (!instance) return;
  void instance.then(async (analytics) => {
    if (!analytics) return;
    const { logEvent } = await import('firebase/analytics');
    if (readConsent() !== 'granted' || !analyticsEnabled()) return;
    logEvent(analytics, 'sign_up', { method: 'register_school' });
  });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useConsentPrompt(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => analyticsEnabled() && (reopened || readConsent() === null),
    () => false,
  );
}

export function resetAnalyticsForTests(): void {
  instance = null;
  memory = null;
  reopened = false;
  opener = null;
  listeners.clear();
}
