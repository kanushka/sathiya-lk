// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db: unknown, path: string) => ({ path })),
  getDoc: vi.fn(),
}));

import { getDoc } from 'firebase/firestore';
import { fetchSchoolNames } from './memberSchools';

const snap = (data?: object) => ({ exists: () => !!data, data: () => data });

beforeEach(() => {
  vi.mocked(getDoc).mockReset();
});

describe('fetchSchoolNames', () => {
  it('maps each school id to its name in the chosen language', async () => {
    vi.mocked(getDoc).mockImplementation((async (ref: { path: string }) =>
      ref.path === 'schools/a' ? snap({ nameEn: 'Alpha', nameSi: 'ඇල්ෆා' }) : snap({ nameEn: 'Beta' })) as never);
    expect(await fetchSchoolNames(['a', 'b'], 'si')).toEqual({ a: 'ඇල්ෆා', b: 'Beta' });
    expect(await fetchSchoolNames(['a'], 'en')).toEqual({ a: 'Alpha' });
  });

  it('falls back to the id when the school is missing or unreadable', async () => {
    vi.mocked(getDoc).mockImplementation((async (ref: { path: string }) => {
      if (ref.path === 'schools/gone') return snap();
      throw new Error('denied');
    }) as never);
    expect(await fetchSchoolNames(['gone', 'locked'], 'en')).toEqual({ gone: 'gone', locked: 'locked' });
  });

  it('returns an empty map for no ids', async () => {
    expect(await fetchSchoolNames([], 'en')).toEqual({});
  });
});
