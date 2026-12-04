// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { DEFAULT_TERMS_VERSION } from '@sathiya/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fb = vi.hoisted(() => ({ auth: { currentUser: null as unknown } }));

vi.mock('../../lib/firebase', () => ({ auth: fb.auth, db: {}, storage: {} }));
vi.mock('../../lib/callable', () => ({ call: vi.fn() }));
vi.mock('firebase/auth', () => ({ createUserWithEmailAndPassword: vi.fn(), updateProfile: vi.fn() }));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db: unknown, path: string) => ({ path })),
  getDoc: vi.fn(),
  updateDoc: vi.fn(),
}));
vi.mock('firebase/storage', () => ({ ref: vi.fn((_s: unknown, path: string) => ({ path })), uploadBytes: vi.fn(), getDownloadURL: vi.fn() }));

import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { getDoc, updateDoc } from 'firebase/firestore';
import { getDownloadURL, uploadBytes } from 'firebase/storage';
import { call } from '../../lib/callable';
import { confirmVerified, createAccount, currentTermsVersion, lookupCensus, registerSchool, uploadLogo } from './api';

beforeEach(() => {
  vi.resetAllMocks();
  fb.auth.currentUser = null;
});

describe('createAccount', () => {
  it('creates the user and sets the display name', async () => {
    const user = { uid: 'u1' };
    vi.mocked(createUserWithEmailAndPassword).mockResolvedValue({ user } as never);
    vi.mocked(updateProfile).mockResolvedValue(undefined);
    await createAccount('a@b.lk', 'pw', 'Amara');
    expect(createUserWithEmailAndPassword).toHaveBeenCalledWith(fb.auth, 'a@b.lk', 'pw');
    expect(updateProfile).toHaveBeenCalledWith(user, { displayName: 'Amara' });
  });

  it('still succeeds when the profile update fails', async () => {
    vi.mocked(createUserWithEmailAndPassword).mockResolvedValue({ user: {} } as never);
    vi.mocked(updateProfile).mockRejectedValue(new Error('x'));
    await expect(createAccount('a@b.lk', 'pw', 'Amara')).resolves.toBeUndefined();
  });

  it('rejects when sign-up fails', async () => {
    vi.mocked(createUserWithEmailAndPassword).mockRejectedValue(new Error('auth/email-already-in-use'));
    await expect(createAccount('a@b.lk', 'pw', 'Amara')).rejects.toMatchObject({ message: 'auth/email-already-in-use' });
    expect(updateProfile).not.toHaveBeenCalled();
  });
});

describe('confirmVerified', () => {
  it('is false when signed out', async () => {
    expect(await confirmVerified()).toBe(false);
  });

  it('is false while the email is unverified', async () => {
    const user = { reload: vi.fn(), emailVerified: false, getIdToken: vi.fn() };
    fb.auth.currentUser = user;
    expect(await confirmVerified()).toBe(false);
    expect(user.reload).toHaveBeenCalled();
    expect(user.getIdToken).not.toHaveBeenCalled();
  });

  it('refreshes the token once verified', async () => {
    const user = { reload: vi.fn(), emailVerified: true, getIdToken: vi.fn() };
    fb.auth.currentUser = user;
    expect(await confirmVerified()).toBe(true);
    expect(user.getIdToken).toHaveBeenCalledWith(true);
  });
});

describe('currentTermsVersion', () => {
  it('reads the version from platform config', async () => {
    vi.mocked(getDoc).mockResolvedValue({ data: () => ({ currentTermsVersion: '2026-05' }) } as never);
    expect(await currentTermsVersion()).toBe('2026-05');
  });

  it('falls back when missing, blank, or unreadable', async () => {
    vi.mocked(getDoc).mockResolvedValue({ data: () => ({ currentTermsVersion: '' }) } as never);
    expect(await currentTermsVersion()).toBe(DEFAULT_TERMS_VERSION);
    vi.mocked(getDoc).mockResolvedValue({ data: () => undefined } as never);
    expect(await currentTermsVersion()).toBe(DEFAULT_TERMS_VERSION);
    vi.mocked(getDoc).mockRejectedValue(new Error('denied'));
    expect(await currentTermsVersion()).toBe(DEFAULT_TERMS_VERSION);
  });
});

describe('callables', () => {
  it('registerSchool returns the new school id', async () => {
    vi.mocked(call).mockResolvedValue({ schoolId: 'new-1' } as never);
    const req = { nameEn: 'X' } as never;
    expect(await registerSchool(req)).toBe('new-1');
    expect(call).toHaveBeenCalledWith('registerSchool', req);
  });

  it('lookupCensus passes the census number', async () => {
    vi.mocked(call).mockResolvedValue({ found: true } as never);
    expect(await lookupCensus('12345')).toEqual({ found: true });
    expect(call).toHaveBeenCalledWith('lookupCensus', { censusNo: '12345' });
  });
});

describe('uploadLogo', () => {
  it.each([
    ['image/png', 'png'],
    ['image/jpeg', 'jpg'],
    ['image/webp', 'webp'],
  ])('uploads %s as .%s and saves the URL on the school', async (type, ext) => {
    vi.mocked(getDownloadURL).mockResolvedValue('https://cdn/logo');
    const file = new File(['x'], 'logo', { type });
    expect(await uploadLogo('s1', file)).toBe('https://cdn/logo');
    expect(uploadBytes).toHaveBeenCalledWith({ path: `schools/s1/logo.${ext}` }, file, { contentType: type });
    expect(updateDoc).toHaveBeenCalledWith({ path: 'schools/s1' }, { logoUrl: 'https://cdn/logo' });
  });

  it('rejects other file types without uploading', async () => {
    await expect(uploadLogo('s1', new File(['x'], 'a.gif', { type: 'image/gif' }))).rejects.toMatchObject({ message: 'Unsupported logo type image/gif' });
    expect(uploadBytes).not.toHaveBeenCalled();
  });
});
