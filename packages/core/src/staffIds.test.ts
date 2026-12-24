// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { describe, expect, it } from 'vitest';
import { closeStaffIdGaps, moveStaffIdsUpAfter, staffIdGaps } from './staffIds';

const list = (...ids: string[]) => ids.map((staffId) => ({ id: `t-${staffId}`, staffId }));
const text = (moves: { from: string; to: string }[]) => moves.map((m) => `${m.from}>${m.to}`);

describe('staffIdGaps', () => {
  it('lists the unused IDs from 001 up to the highest', () => {
    expect(staffIdGaps(list('SCC006', 'SCC002', 'SCC003'), 'SCC')).toEqual(['SCC001', 'SCC004', 'SCC005']);
  });
  it('finds none in a full list, an empty list or a list of old prefixes', () => {
    expect(staffIdGaps(list('SCC001', 'SCC002'), 'SCC')).toEqual([]);
    expect(staffIdGaps([], 'SCC')).toEqual([]);
    expect(staffIdGaps(list('OLD004'), 'SCC')).toEqual([]);
  });
});

describe('closeStaffIdGaps', () => {
  it('closes every gap from 001 and keeps the order', () => {
    expect(text(closeStaffIdGaps(list('SCC009', 'SCC002', 'SCC005'), 'SCC'))).toEqual(['SCC002>SCC001', 'SCC005>SCC002', 'SCC009>SCC003']);
  });
  it('names only the teachers whose ID changes', () => {
    expect(closeStaffIdGaps(list('SCC001', 'SCC003'), 'SCC')).toEqual([{ teacherId: 't-SCC003', from: 'SCC003', to: 'SCC002' }]);
  });
  it('never moves an old prefix', () => {
    expect(text(closeStaffIdGaps(list('OLD005', 'SCC002'), 'SCC'))).toEqual(['SCC002>SCC001']);
  });
});

describe('moveStaffIdsUpAfter', () => {
  const teachers = list('SCC001', 'SCC003', 'SCC004', 'SCC007', 'OLD009');
  it('drops every ID above the leaver by one and leaves other gaps open', () => {
    expect(text(moveStaffIdsUpAfter(teachers, 't-SCC003', 'SCC')!)).toEqual(['SCC004>SCC003', 'SCC007>SCC006']);
  });
  it('moves everyone else when the first leaves, and nobody when the last leaves', () => {
    expect(text(moveStaffIdsUpAfter(teachers, 't-SCC001', 'SCC')!)).toEqual(['SCC003>SCC002', 'SCC004>SCC003', 'SCC007>SCC006']);
    expect(moveStaffIdsUpAfter(teachers, 't-SCC007', 'SCC')).toEqual([]);
  });
  it('is not possible for a leaver with an old prefix', () => {
    expect(moveStaffIdsUpAfter(teachers, 't-OLD009', 'SCC')).toBeNull();
  });
});
