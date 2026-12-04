// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { renderHook, waitFor, act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db: unknown, path: string) => ({ path })),
  getDocs: vi.fn(),
}));
vi.mock('../../lib/firestore', () => ({ useDoc: vi.fn() }));

import { getDocs } from 'firebase/firestore';
import { useDoc } from '../../lib/firestore';
import { useReliefDay } from './useReliefDay';

const docs = (...ids: string[]) => ({ docs: ids.map((id) => ({ id, data: () => ({ name: id }) })) });
const idle = { loading: false };

function mockDocs(byPath: Record<string, object>) {
  vi.mocked(useDoc).mockImplementation(((path: string | null) => (path && byPath[path] ? byPath[path] : idle)) as never);
}

beforeEach(() => {
  vi.resetAllMocks();
  mockDocs({});
});

describe('useReliefDay', () => {
  it('stays idle without a year', () => {
    const { result } = renderHook(() => useReliefDay('s1', null, '2026-03-02'));
    expect(result.current.loading).toBe(false);
    expect(result.current.doc).toBeNull();
    expect(result.current.notified).toBeNull();
    expect(result.current.stats).toEqual({ counts: {} });
    expect(getDocs).not.toHaveBeenCalled();
  });

  it('reads the day, stats and notified docs for the year and date', () => {
    vi.mocked(getDocs).mockResolvedValue(docs() as never);
    renderHook(() => useReliefDay('s1', 'y1', '2026-03-02'));
    const paths = vi.mocked(useDoc).mock.calls.map((c) => c[0]);
    expect(paths).toContain('schools/s1/years/y1/reliefDays/2026-03-02');
    expect(paths).toContain('schools/s1/years/y1/reliefMeta/stats');
    expect(paths).toContain('schools/s1/years/y1/reliefMeta/notified_2026-03-02');
  });

  it('loads published teacher snapshots and returns the day data', async () => {
    mockDocs({
      'schools/s1/years/y1/reliefDays/2026-03-02': { loading: false, data: { absences: [] } },
      'schools/s1/years/y1/reliefMeta/stats': { loading: false, data: { counts: { t1: 2 } } },
    });
    vi.mocked(getDocs).mockResolvedValue(docs('t1', 't2') as never);
    const { result } = renderHook(() => useReliefDay('s1', 'y1', '2026-03-02'));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect([...result.current.snaps.keys()]).toEqual(['t1', 't2']);
    expect(result.current.doc).toEqual({ absences: [] });
    expect(result.current.stats).toEqual({ counts: { t1: 2 } });
    expect(result.current.error).toBeUndefined();
  });

  it('is loading while a document is still loading', async () => {
    mockDocs({ 'schools/s1/years/y1/reliefDays/2026-03-02': { loading: true } });
    vi.mocked(getDocs).mockResolvedValue(docs() as never);
    const { result } = renderHook(() => useReliefDay('s1', 'y1', '2026-03-02'));
    await waitFor(() => expect(getDocs).toHaveBeenCalled());
    expect(result.current.loading).toBe(true);
  });

  it('surfaces a snapshot load error, and reloadSnaps refetches', async () => {
    const error = new Error('denied');
    vi.mocked(getDocs).mockRejectedValueOnce(error).mockResolvedValueOnce(docs('t1') as never);
    const { result } = renderHook(() => useReliefDay('s1', 'y1', '2026-03-02'));
    await waitFor(() => expect(result.current.error).toBe(error));
    expect(result.current.snaps.size).toBe(0);
    act(() => result.current.reloadSnaps?.());
    await waitFor(() => expect(result.current.snaps.size).toBe(1));
    expect(result.current.error).toBeUndefined();
  });

  it('surfaces a document error', async () => {
    const error = new Error('nope');
    mockDocs({ 'schools/s1/years/y1/reliefMeta/stats': { loading: false, error } });
    vi.mocked(getDocs).mockResolvedValue(docs() as never);
    const { result } = renderHook(() => useReliefDay('s1', 'y1', '2026-03-02'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe(error);
  });
});
