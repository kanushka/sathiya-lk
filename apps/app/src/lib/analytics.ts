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

export function analyticsAllowed(env: AnalyticsEnv, nav: { webdriver?: boolean } | undefined): boolean {
  if (!env.PROD) return false;
  if (env.VITE_FIREBASE_ENV === 'staging') return false;
  if (env.VITE_USE_EMULATORS === 'true') return false;
  if (nav?.webdriver) return false;
  return true;
}

export const analyticsEnabled = (): boolean =>
  analyticsAllowed(import.meta.env, typeof navigator === 'undefined' ? undefined : navigator);

let memory: Consent | null = null;

export function readConsent(): Consent | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === 'granted' || v === 'denied' ? v : memory;
  } catch {
    return memory;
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
  if (!(await mod.isSupported())) return null;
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
    // Storage blocked: the choice lasts for this page view only.
  }
  reopened = false;
  if (instance) toggle(choice === 'granted');
  else if (choice === 'granted' && analyticsEnabled()) instance = start().catch(() => null);
  notify();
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
