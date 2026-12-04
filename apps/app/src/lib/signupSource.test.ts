// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { beforeEach, describe, expect, it } from 'vitest';
import { captureSignupSource, clearSignupSource, readSignupSource, SIGNUP_SOURCE_KEY, SIGNUP_SOURCE_TTL_MS } from './signupSource';

const APP = 'https://app.sathiya.kanushka.com';
const T0 = 1_800_000_000_000;

beforeEach(() => localStorage.clear());

describe('signupSource', () => {
  it('keeps the utm params and referrer host of a register link', () => {
    captureSignupSource(`${APP}/register?utm_source=youtube&utm_medium=reel&utm_campaign=tt2027&utm_content=teacher-phone`, 'https://www.youtube.com/shorts/abc', T0);
    expect(readSignupSource(T0 + 1000)).toEqual({ source: 'youtube', medium: 'reel', campaign: 'tt2027', content: 'teacher-phone', referrer: 'www.youtube.com' });
  });

  it('keeps the first touch and ignores later links', () => {
    captureSignupSource(`${APP}/register?utm_source=tiktok`, '', T0);
    captureSignupSource(`${APP}/register?utm_source=facebook&utm_content=x`, 'https://facebook.com/', T0 + 1000);
    expect(readSignupSource(T0 + 2000)).toEqual({ source: 'tiktok' });
  });

  it('expires after 30 days and lets a new link take over', () => {
    captureSignupSource(`${APP}/register?utm_source=tiktok`, '', T0);
    expect(readSignupSource(T0 + SIGNUP_SOURCE_TTL_MS + 1)).toBeUndefined();
    expect(localStorage.getItem(SIGNUP_SOURCE_KEY)).toBeNull();
    captureSignupSource(`${APP}/register?utm_source=instagram`, '', T0 + SIGNUP_SOURCE_TTL_MS + 2);
    expect(readSignupSource(T0 + SIGNUP_SOURCE_TTL_MS + 3)).toEqual({ source: 'instagram' });
  });

  it('stores nothing without utm params or an outside referrer', () => {
    captureSignupSource(`${APP}/login?foo=bar&utm_source=%20%20`, '', T0);
    captureSignupSource(`${APP}/register`, `${APP}/login`, T0);
    captureSignupSource(`${APP}/register`, 'https://sathiya-lk.firebaseapp.com/__/auth/handler', T0);
    captureSignupSource(`${APP}/register`, 'https://accounts.google.com/', T0);
    captureSignupSource(`${APP}/register`, 'not a url', T0);
    captureSignupSource('not a url', '', T0);
    expect(localStorage.getItem(SIGNUP_SOURCE_KEY)).toBeNull();
    expect(readSignupSource(T0)).toBeUndefined();
  });

  it('keeps an outside referrer alone', () => {
    captureSignupSource(`${APP}/register`, 'https://sathiya.kanushka.com/si/', T0);
    expect(readSignupSource(T0)).toEqual({ referrer: 'sathiya.kanushka.com' });
  });

  it('trims and caps long values', () => {
    captureSignupSource(`${APP}/register?utm_source=%20whatsapp%20&utm_content=${'x'.repeat(500)}`, '', T0);
    expect(readSignupSource(T0)).toEqual({ source: 'whatsapp', content: 'x'.repeat(100) });
  });

  it('ignores junk in storage', () => {
    localStorage.setItem(SIGNUP_SOURCE_KEY, '{nope');
    expect(readSignupSource(T0)).toBeUndefined();
    localStorage.setItem(SIGNUP_SOURCE_KEY, JSON.stringify({ source: 'youtube' }));
    expect(readSignupSource(T0)).toBeUndefined();
    localStorage.setItem(SIGNUP_SOURCE_KEY, JSON.stringify({ source: 42, evil: 'x', campaign: 'tt2027', at: T0 }));
    expect(readSignupSource(T0)).toEqual({ campaign: 'tt2027' });
  });

  it('lets a link replace an unexpired record with no usable fields', () => {
    localStorage.setItem(SIGNUP_SOURCE_KEY, JSON.stringify({ source: 42, at: T0 }));
    captureSignupSource(`${APP}/register?utm_source=youtube`, '', T0 + 1000);
    expect(readSignupSource(T0 + 2000)).toEqual({ source: 'youtube' });
  });

  it('clears after registration', () => {
    captureSignupSource(`${APP}/register?utm_source=linkedin`, '', T0);
    clearSignupSource();
    expect(readSignupSource(T0)).toBeUndefined();
  });
});
