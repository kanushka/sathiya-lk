// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/firebase', () => ({ db: {} }));
vi.mock('../../lib/callable', () => ({ call: vi.fn() }));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db: unknown, path: string) => ({ path })),
  getDoc: vi.fn(),
  onSnapshot: vi.fn(),
}));

import { getDoc, onSnapshot } from 'firebase/firestore';
import { call } from '../../lib/callable';
import { joinSchool, ownJoinRequest, watchOwnJoinRequest } from './api';

const req = { uid: 'u1', status: 'pending' };

beforeEach(() => {
  vi.resetAllMocks();
});

describe('joinSchool', () => {
  it('sends only the token when nothing else is known', async () => {
    vi.mocked(call).mockResolvedValue({ status: 'joined' } as never);
    await joinSchool({ token: 't' });
    expect(call).toHaveBeenCalledWith('joinSchool', { token: 't' });
  });

  it('adds school and staff ids when given', async () => {
    await joinSchool({ token: 't', sid: 's1' }, 'staff-9');
    expect(call).toHaveBeenCalledWith('joinSchool', { token: 't', schoolId: 's1', staffId: 'staff-9' });
  });
});

describe('ownJoinRequest', () => {
  it('reads the request under the school', async () => {
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true, data: () => req } as never);
    expect(await ownJoinRequest('s1', 'u1')).toEqual(req);
    expect(vi.mocked(getDoc).mock.calls[0]![0]).toEqual({ path: 'schools/s1/joinRequests/u1' });
  });

  it('returns null when there is none', async () => {
    vi.mocked(getDoc).mockResolvedValue({ exists: () => false } as never);
    expect(await ownJoinRequest('s1', 'u1')).toBeNull();
  });
});

describe('watchOwnJoinRequest', () => {
  it('reports the request or null on each snapshot and returns the unsubscribe', () => {
    const unsub = vi.fn();
    vi.mocked(onSnapshot).mockReturnValue(unsub as never);
    const onChange = vi.fn();
    expect(watchOwnJoinRequest('s1', 'u1', onChange)).toBe(unsub);
    const [, next, onError] = vi.mocked(onSnapshot).mock.calls[0] as unknown as [unknown, (s: unknown) => void, () => void];
    next({ exists: () => true, data: () => req });
    next({ exists: () => false });
    expect(onChange).toHaveBeenNthCalledWith(1, req);
    expect(onChange).toHaveBeenNthCalledWith(2, null);
    expect(() => onError()).not.toThrow();
  });
});
