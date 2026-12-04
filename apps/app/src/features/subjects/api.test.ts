// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { STANDARD_SUBJECTS } from '@sathiya/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  addDoc: vi.fn(),
  collection: vi.fn((_db: unknown, path: string) => ({ path })),
  deleteField: vi.fn(() => 'DELETE'),
  doc: vi.fn((...args: unknown[]) => ({ ref: args.slice(1) })),
  getDoc: vi.fn(),
  updateDoc: vi.fn(),
  writeBatch: vi.fn(),
}));

import { addDoc, getDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { addSubject, addSubjects, cleanSubject, fetchDefaultSubjects, updateSubject } from './api';

const maths = { nameEn: ' Maths ', nameSi: ' ගණිතය ', short: ' Ma ', color: '#123456' };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('cleanSubject', () => {
  it('trims text and drops a blank Sinhala name', () => {
    expect(cleanSubject(maths)).toEqual({ nameEn: 'Maths', nameSi: 'ගණිතය', short: 'Ma', color: '#123456' });
    expect(cleanSubject({ ...maths, nameSi: '  ' })).toEqual({ nameEn: 'Maths', short: 'Ma', color: '#123456' });
  });
});

describe('writes', () => {
  it('adds one cleaned subject under the school', async () => {
    await addSubject('s1', maths);
    expect(addDoc).toHaveBeenCalledWith({ path: 'schools/s1/subjects' }, cleanSubject(maths));
  });

  it('adds many subjects in one batch', async () => {
    const set = vi.fn();
    const commit = vi.fn().mockResolvedValue(undefined);
    vi.mocked(writeBatch).mockReturnValue({ set, commit } as never);
    await addSubjects('s1', [maths, { ...maths, nameEn: 'Art' }]);
    expect(set).toHaveBeenCalledTimes(2);
    expect(set.mock.calls[1]![1]).toMatchObject({ nameEn: 'Art' });
    expect(commit).toHaveBeenCalledOnce();
  });

  it('updates a subject and removes a cleared Sinhala name', async () => {
    await updateSubject('s1', 'x', maths);
    expect(vi.mocked(updateDoc).mock.calls[0]![1]).toMatchObject({ nameSi: 'ගණිතය' });
    await updateSubject('s1', 'x', { ...maths, nameSi: '' });
    expect(vi.mocked(updateDoc).mock.calls[1]![1]).toMatchObject({ nameSi: 'DELETE' });
  });
});

describe('fetchDefaultSubjects', () => {
  it('uses the platform list when set', async () => {
    const subjects = [{ nameEn: 'Only', short: 'On', color: '#000000' }];
    vi.mocked(getDoc).mockResolvedValue({ data: () => ({ subjects }) } as never);
    expect(await fetchDefaultSubjects()).toEqual(subjects);
  });

  it('falls back to the standard list when missing or empty', async () => {
    vi.mocked(getDoc).mockResolvedValue({ data: () => undefined } as never);
    expect(await fetchDefaultSubjects()).toBe(STANDARD_SUBJECTS);
    vi.mocked(getDoc).mockResolvedValue({ data: () => ({ subjects: [] }) } as never);
    expect(await fetchDefaultSubjects()).toBe(STANDARD_SUBJECTS);
  });
});
