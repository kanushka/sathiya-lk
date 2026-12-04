// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { TermsVersion } from '@sathiya/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db: unknown, path: string) => ({ path })),
  runTransaction: vi.fn(),
  setDoc: vi.fn(),
}));

import { runTransaction, setDoc } from 'firebase/firestore';
import { firestorePlatformWriter, hexColor, TermsExistsError, termsCollectionPath } from './platform';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('firestorePlatformWriter', () => {
  it('replaces the default subjects document', async () => {
    const d = { subjects: [] } as never;
    await firestorePlatformWriter.saveDefaultSubjects(d);
    expect(setDoc).toHaveBeenCalledWith({ path: 'platform/defaultSubjects' }, d);
  });

  it('merges the announcement into config and omits an absent Sinhala text', async () => {
    await firestorePlatformWriter.saveAnnouncement({ textEn: 'Hi', active: true, updatedAt: 1 } as never);
    await firestorePlatformWriter.saveAnnouncement({ textEn: 'Hi', textSi: 'ආයුබෝවන්', active: true, updatedAt: 1 } as never);
    const calls = vi.mocked(setDoc).mock.calls;
    expect(calls[0]).toEqual([{ path: 'platform/config' }, { announcement: { textEn: 'Hi', active: true, updatedAt: 1 } }, { merge: true }]);
    expect(calls[1]![1]).toEqual({ announcement: { textEn: 'Hi', textSi: 'ආයුබෝවන්', active: true, updatedAt: 1 } });
  });

  const terms = { version: '2026-02' } as TermsVersion;
  const runWith = (exists: boolean) => {
    const tx = { get: vi.fn().mockResolvedValue({ exists: () => exists }), set: vi.fn() };
    vi.mocked(runTransaction).mockImplementation((async (_db: unknown, fn: (t: typeof tx) => Promise<void>) => fn(tx)) as never);
    return tx;
  };

  it('publishes a new terms version and makes it current', async () => {
    const tx = runWith(false);
    await firestorePlatformWriter.publishTerms(terms);
    expect(tx.set).toHaveBeenCalledWith({ path: 'platform/terms/versions/2026-02' }, terms);
    expect(tx.set).toHaveBeenCalledWith({ path: 'platform/config' }, { currentTermsVersion: '2026-02' }, { merge: true });
  });

  it('refuses to overwrite an existing terms version', async () => {
    const tx = runWith(true);
    await expect(firestorePlatformWriter.publishTerms(terms)).rejects.toBeInstanceOf(TermsExistsError);
    expect(tx.set).not.toHaveBeenCalled();
  });
});

describe('helpers', () => {
  it('derives the terms collection path', () => {
    expect(termsCollectionPath).toBe('platform/terms/versions');
  });

  it('accepts only six-digit hex colours', () => {
    expect(hexColor.test('#A1b2C3')).toBe(true);
    expect(hexColor.test('#abc')).toBe(false);
    expect(hexColor.test('A1b2C3')).toBe(false);
  });
});
