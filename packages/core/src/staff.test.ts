// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { describe, expect, it } from 'vitest';
import { codeClashes, formatStaffId, isValidStaffId, nextStaffNumber, staffNumber, suggestTeacherCode, teacherCode } from './staff';

describe('staff ids', () => {
  it('formats zero-padded', () => {
    expect(formatStaffId('SCC', 24)).toBe('SCC024');
    expect(formatStaffId('SCC', 1)).toBe('SCC001');
  });
  it('validates', () => {
    expect(isValidStaffId('SCC', 'SCC024')).toBe(true);
    expect(isValidStaffId('SCC', 'SCC24')).toBe(false);
    expect(isValidStaffId('SCC', 'SCC0245')).toBe(false);
    expect(isValidStaffId('SCC', 'ABC024')).toBe(false);
    expect(isValidStaffId('S', 'S024')).toBe(false);
  });
  it('computes next number', () => {
    expect(nextStaffNumber(['SCC001', 'SCC007'], 'SCC')).toBe(8);
    expect(nextStaffNumber([], 'SCC')).toBe(1);
    expect(nextStaffNumber(['XYZ009', 'SCC02'], 'SCC')).toBe(1);
  });
});

describe('suggestTeacherCode', () => {
  it.each([
    ['K. E. R. M. Perera', 'KERMP'],
    ['A. G. Perera', 'AGP'],
    ['Nimal Silva', 'NS'],
    ['Mrs W. H. Y. Silva', 'WHYS'],
    ['Ven. K. Dhammika Thero', 'KDT'],
    ['A B C D E F G H I J', 'ABCDEFGH'],
    ['නිමල් සිල්වා', ''],
    ['  ', ''],
  ])('%s → %s', (name, code) => expect(suggestTeacherCode(name)).toBe(code));
});

it('teacherCode prefers the saved code', () => {
  expect(teacherCode({ code: 'AGP', name: 'Nimal Silva' })).toBe('AGP');
  expect(teacherCode({ name: 'Nimal Silva' })).toBe('NS');
});

it.each([
  ['SAT', 'SAT012', '12'],
  ['SAT', 'SAT100', '100'],
  ['SAT', 'SAT000', '0'],
  ['SAT', 'XY7', 'XY7'],
])('staffNumber(%s, %s) → %s', (p, id, n) => expect(staffNumber(p, id)).toBe(n));

it('codeClashes groups case-insensitive duplicates of effective codes', () => {
  const ts = [
    { id: 'a', name: 'Nimal Silva' },
    { id: 'b', name: 'N. Sena' },
    { id: 'c', code: 'ns', name: 'X' },
    { id: 'd', name: 'සිල්වා' },
  ];
  expect(codeClashes(ts)).toEqual([{ code: 'NS', teacherIds: ['a', 'b', 'c'] }]);
});
