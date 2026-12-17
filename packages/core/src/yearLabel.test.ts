// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { describe, expect, it } from 'vitest';
import { firstYearLabel, yearLabelError } from './yearLabel';

describe('yearLabelError', () => {
  it('accepts a new 4-digit year, trimmed', () => {
    expect(yearLabelError('2027', ['2026'])).toBeNull();
    expect(yearLabelError(' 2027 ', [])).toBeNull();
    expect(yearLabelError('2000', [])).toBeNull();
    expect(yearLabelError('2100', [])).toBeNull();
  });
  it.each(['', 'abc', '27', '20277', '1999', '2101', '20x7', '2027-28'])('rejects %j as a bad format', (l) => {
    expect(yearLabelError(l, [])).toBe('format');
  });
  it('rejects a label an existing year already has', () => {
    expect(yearLabelError('2027', ['2026', '2027'])).toBe('duplicate');
    expect(yearLabelError('2027', [' 2027'])).toBe('duplicate');
  });
});

describe('firstYearLabel', () => {
  it('is the current Colombo year until the end of September', () => {
    expect(firstYearLabel(new Date('2026-03-01T00:00:00Z'))).toBe('2026');
    expect(firstYearLabel(new Date('2026-09-30T18:00:00Z'))).toBe('2026');
  });

  it('is the next year from October, in Colombo time', () => {
    expect(firstYearLabel(new Date('2026-09-30T18:30:00Z'))).toBe('2027');
    expect(firstYearLabel(new Date('2026-12-31T18:00:00Z'))).toBe('2027');
    expect(firstYearLabel(new Date('2026-12-31T18:30:00Z'))).toBe('2027');
  });
});
