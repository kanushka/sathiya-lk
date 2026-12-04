// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/firebase', () => ({ auth: { name: 'auth' }, db: {} }));
vi.mock('../../lib/callable', () => ({ call: vi.fn() }));
vi.mock('firebase/auth', () => ({
  applyActionCode: vi.fn(),
  checkActionCode: vi.fn(),
  confirmPasswordReset: vi.fn(),
  GoogleAuthProvider: class GoogleAuthProvider {},
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  verifyPasswordResetCode: vi.fn(),
}));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db: unknown, path: string) => ({ collection: path })),
  doc: vi.fn((_db: unknown, path: string) => ({ path })),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  limit: vi.fn((n: number) => ({ limit: n })),
  orderBy: vi.fn((f: string) => ({ orderBy: f })),
  query: vi.fn((...args: unknown[]) => ({ query: args })),
  where: vi.fn((f: string, op: string, v: string) => ({ where: [f, op, v] })),
}));

import { applyActionCode, checkActionCode, confirmPasswordReset, GoogleAuthProvider, signInWithEmailAndPassword, signInWithPopup, verifyPasswordResetCode } from 'firebase/auth';
import { getDoc, getDocs, where } from 'firebase/firestore';
import { call } from '../../lib/callable';
import {
  applyEmailCode,
  claimInvites,
  confirmNewPassword,
  getDirectorySchool,
  getRecoveredEmail,
  getResetEmail,
  reportSchool,
  searchSchools,
  signInWithGoogle,
  signInWithPassword,
} from './api';

const auth = { name: 'auth' };
const dirDoc = (id: string, data: Record<string, unknown>) => ({ id, data: () => data });

beforeEach(() => {
  vi.resetAllMocks();
});

describe('searchSchools', () => {
  it('returns nothing for a blank search without querying', async () => {
    expect(await searchSchools('   ')).toEqual([]);
    expect(getDocs).not.toHaveBeenCalled();
  });

  it('searches name and city by lower-case prefix, drops disabled schools and merges duplicates', async () => {
    const mahinda = dirDoc('s1', { nameEn: 'Mahinda College', nameSi: 'මහින්ද', district: 'Galle', city: 'Galle' });
    const disabled = dirDoc('s2', { nameEn: 'Old', district: 'Galle', status: 'disabled' });
    const cityOnly = dirDoc('s3', { nameEn: 'Other', district: 'Galle', city: 'Galle' });
    vi.mocked(getDocs)
      .mockResolvedValueOnce({ docs: [mahinda, disabled] } as never)
      .mockResolvedValueOnce({ docs: [mahinda, cityOnly] } as never);
    const result = await searchSchools(' Gall ');
    expect(where).toHaveBeenCalledWith('nameLower', '>=', 'gall');
    expect(where).toHaveBeenCalledWith('cityLower', '<=', 'gall');
    expect(result).toEqual([
      { id: 's1', nameEn: 'Mahinda College', nameSi: 'මහින්ද', district: 'Galle', city: 'Galle', status: 'active' },
      { id: 's3', nameEn: 'Other', district: 'Galle', city: 'Galle', status: 'active' },
    ]);
  });
});

describe('getDirectorySchool', () => {
  it('returns the school when listed', async () => {
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true, id: 's1', data: () => ({ nameEn: 'A', district: 'D', status: 'disabled' }) } as never);
    expect(await getDirectorySchool('s1')).toEqual({ id: 's1', nameEn: 'A', district: 'D', status: 'disabled' });
    expect(vi.mocked(getDoc).mock.calls[0]![0]).toEqual({ path: 'schoolDirectory/s1' });
  });

  it('returns null when not listed', async () => {
    vi.mocked(getDoc).mockResolvedValue({ exists: () => false } as never);
    expect(await getDirectorySchool('nope')).toBeNull();
  });
});

describe('sign-in', () => {
  it('signs in with email and password', async () => {
    await signInWithPassword('a@b.lk', 'pw');
    expect(signInWithEmailAndPassword).toHaveBeenCalledWith(auth, 'a@b.lk', 'pw');
  });

  it('signs in with a Google popup', async () => {
    await signInWithGoogle();
    const [a, provider] = vi.mocked(signInWithPopup).mock.calls[0]!;
    expect(a).toEqual(auth);
    expect(provider).toBeInstanceOf(GoogleAuthProvider);
  });
});

describe('callables', () => {
  it('claimInvites and reportSchool call the functions', async () => {
    await claimInvites();
    const req = { schoolId: 's1', reason: 'spam' } as never;
    await reportSchool(req);
    expect(call).toHaveBeenNthCalledWith(1, 'claimInvites', {});
    expect(call).toHaveBeenNthCalledWith(2, 'reportSchool', req);
  });
});

describe('email action codes', () => {
  it('applies the code', async () => {
    await applyEmailCode('c1');
    expect(applyActionCode).toHaveBeenCalledWith(auth, 'c1');
  });

  it('reads the email for a reset code and sets the new password', async () => {
    vi.mocked(verifyPasswordResetCode).mockResolvedValue('a@b.lk');
    expect(await getResetEmail('c1')).toBe('a@b.lk');
    await confirmNewPassword('c1', 'new-pw');
    expect(confirmPasswordReset).toHaveBeenCalledWith(auth, 'c1', 'new-pw');
  });

  it('returns the recovered email, or empty when absent', async () => {
    vi.mocked(checkActionCode).mockResolvedValueOnce({ data: { email: 'old@b.lk' } } as never);
    expect(await getRecoveredEmail('c1')).toBe('old@b.lk');
    vi.mocked(checkActionCode).mockResolvedValueOnce({ data: {} } as never);
    expect(await getRecoveredEmail('c1')).toBe('');
  });
});
