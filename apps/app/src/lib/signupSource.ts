// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { SIGNUP_KEYS, type SignupInput } from '@sathiya/core';

export const SIGNUP_SOURCE_KEY = 'sathiya.signupSource';
export const SIGNUP_SOURCE_TTL_MS = 30 * 86_400_000;
const MAX_LEN = 100;
const UTM = { source: 'utm_source', medium: 'utm_medium', campaign: 'utm_campaign', content: 'utm_content' } as const;
// Sign-in round trips and our own pages say nothing about where the visitor came from.
const IGNORED_REFERRERS = [/\.firebaseapp\.com$/, /\.web\.app$/, /^accounts\.google\.com$/];

interface Stored extends SignupInput {
  at: number;
}

const clean = (v: string | null | undefined): string | undefined => {
  const s = v?.trim().slice(0, MAX_LEN);
  return s || undefined;
};

function referrerHost(referrer: string, ownHost: string): string | undefined {
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    if (!host || host === ownHost.toLowerCase() || IGNORED_REFERRERS.some((re) => re.test(host))) return undefined;
    return host;
  } catch {
    return undefined;
  }
}

function load(now: number): Stored | undefined {
  try {
    const raw = localStorage.getItem(SIGNUP_SOURCE_KEY);
    if (!raw) return undefined;
    const v = JSON.parse(raw) as Stored;
    if (typeof v?.at !== 'number' || now - v.at > SIGNUP_SOURCE_TTL_MS || v.at > now) {
      localStorage.removeItem(SIGNUP_SOURCE_KEY);
      return undefined;
    }
    return v;
  } catch {
    return undefined;
  }
}

// First touch wins: a later link never overwrites a stored source until it expires or a school is registered.
export function captureSignupSource(url: string, referrer: string, now = Date.now()): void {
  if (readSignupSource(now)) return;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return;
  }
  const found: SignupInput = {};
  for (const [key, param] of Object.entries(UTM) as [keyof typeof UTM, string][]) {
    const v = clean(parsed.searchParams.get(param));
    if (v) found[key] = v;
  }
  const ref = referrer ? clean(referrerHost(referrer, parsed.hostname)) : undefined;
  if (ref) found.referrer = ref;
  if (!Object.keys(found).length) return;
  try {
    localStorage.setItem(SIGNUP_SOURCE_KEY, JSON.stringify({ ...found, at: now } satisfies Stored));
  } catch {
    return;
  }
}

export function readSignupSource(now = Date.now()): SignupInput | undefined {
  const v = load(now);
  if (!v) return undefined;
  const out: SignupInput = {};
  for (const key of SIGNUP_KEYS) {
    const s = typeof v[key] === 'string' ? clean(v[key]) : undefined;
    if (s) out[key] = s;
  }
  return Object.keys(out).length ? out : undefined;
}

export function clearSignupSource(): void {
  try {
    localStorage.removeItem(SIGNUP_SOURCE_KEY);
  } catch {
    return;
  }
}
