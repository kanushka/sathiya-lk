// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { describe, expect, it } from 'vitest';
import { SUBJECT_BANDS, missingDefaults, standardList, subjectsForGrades } from './defaultSubjects';
import { STANDARD_SUBJECTS } from './standardSubjects';

describe('standardList', () => {
  it('falls back to the built-in list when the platform list is missing or empty', () => {
    expect(standardList(undefined)).toEqual(STANDARD_SUBJECTS);
    expect(standardList([])).toEqual(STANDARD_SUBJECTS);
  });
  it('prefers the platform list when it has subjects', () => {
    const own = [{ nameEn: 'Drama', short: 'Dra', color: '#EBDDF2' }];
    expect(standardList(own)).toBe(own);
  });
});

describe('missingDefaults', () => {
  it('adds every standard subject to an empty school', () => {
    const added = missingDefaults([], standardList(undefined));
    expect(added).toHaveLength(STANDARD_SUBJECTS.length);
    expect(added).toContainEqual({ nameEn: 'English', nameSi: 'ඉංග්‍රීසි', short: 'Eng', color: '#E3E9D2' });
  });
  it('adds only the missing ones to a partial list', () => {
    const added = missingDefaults([{ nameEn: 'English' }, { nameEn: ' mathematics ' }], standardList(undefined));
    expect(added).toHaveLength(STANDARD_SUBJECTS.length - 2);
    expect(added.map((s) => s.nameEn)).not.toContain('English');
    expect(added.map((s) => s.nameEn)).not.toContain('Mathematics');
  });
});

describe('missingDefaults short names', () => {
  it('keeps added short names unique against existing ones', () => {
    const added = missingDefaults([{ nameEn: 'Mental Arithmetic', short: 'math' }], [{ nameEn: 'Mathematics', short: 'Math', color: '#D4ECEA' }]);
    expect(added).toEqual([{ nameEn: 'Mathematics', short: 'Math2', color: '#D4ECEA' }]);
  });
});

describe('missingDefaults aliases', () => {
  it('treats a known alias or matching short name as the same subject', () => {
    const added = missingDefaults(
      [{ nameEn: 'Maths', short: 'Maths' }, { nameEn: 'ICT', short: 'ICT' }],
      [
        { nameEn: 'Mathematics', short: 'Math', color: '#D4ECEA' },
        { nameEn: 'Information & Communication Technology', short: 'ICT', color: '#DDEFF2' },
        { nameEn: 'Science', short: 'Sci', color: '#DCE7FA' },
      ],
    );
    expect(added.map((s) => s.nameEn)).toEqual(['Science']);
  });
  it('does not take a name with the same initials as a default for that default', () => {
    const added = missingDefaults([{ nameEn: 'Music Theory', short: 'MTh' }], STANDARD_SUBJECTS);
    expect(added).toHaveLength(STANDARD_SUBJECTS.length);
    expect(added.map((s) => s.nameEn)).toContain('Mother Tongue');
  });
  it('never leaves a colliding entry with an empty short name', () => {
    const added = missingDefaults([{ nameEn: 'Other', short: 'X' }], [{ nameEn: 'වෙනත්', short: 'x', color: '#E9E9E9' }]);
    expect(added).toEqual([{ nameEn: 'වෙනත්', short: 'වෙනත්', color: '#E9E9E9' }]);
  });

  it('adds only one default per Sinhala name', () => {
    const added = missingDefaults(
      [],
      [
        { nameEn: 'Mathematics', nameSi: 'ගණිතය', short: 'Maths', color: '#D4ECEA' },
        { nameEn: 'Arithmetic', nameSi: 'ගණිතය', short: 'Arith', color: '#D4ECEA' },
      ],
    );
    expect(added.map((d) => d.nameEn)).toEqual(['Mathematics']);
  });
});

describe('subjectsForGrades', () => {
  const names = (grades: number[]) => subjectsForGrades(STANDARD_SUBJECTS, grades).map((s) => s.nameEn);

  it.each([[[1, 5], 13], [[1, 11], 69], [[6, 13], 83], [[1, 13], 92]])('grades %j get %i subjects', ([a, b], n) => {
    const grades = Array.from({ length: b! - a! + 1 }, (_, i) => a! + i);
    expect(names(grades)).toHaveLength(n as number);
  });
  it('every default subject has a band and every band short exists', () => {
    const banded = new Set(SUBJECT_BANDS.flatMap((b) => b.shorts));
    expect([...banded].sort()).toEqual(STANDARD_SUBJECTS.map((s) => s.short).sort());
  });
  it('a primary school gets one Religion and no A/L subject', () => {
    expect(names([1, 2, 3])).toContain('Religion');
    expect(names([1, 2, 3])).not.toContain('Buddhism');
    expect(names([1, 2, 3])).not.toContain('Physics');
  });
  it('keeps a platform subject that has no band, and matches banded ones by name', () => {
    const list = [{ nameEn: 'Chess', short: 'Chs', color: '#E9E9E9' }, { nameEn: ' physics ', short: 'P', color: '#E9E9E9' }];
    expect(subjectsForGrades(list, [3]).map((s) => s.nameEn)).toEqual(['Chess']);
  });
  it('matches by Sinhala name and keeps the input order', () => {
    const list = [
      { nameEn: 'Zoo', short: 'Zoo', color: '#E9E9E9' },
      { nameEn: 'Bhauthika', nameSi: ' භෞතික විද්‍යාව ', short: 'B', color: '#E9E9E9' },
      { nameEn: 'mathematics', short: 'M', color: '#E9E9E9' },
    ];
    expect(subjectsForGrades(list, [12])).toEqual(list);
    expect(subjectsForGrades(list, [3]).map((s) => s.nameEn)).toEqual(['Zoo', 'mathematics']);
  });
});

it('loading defaults into a school with the old 72 adds exactly the 20 new ones', () => {
  const added = missingDefaults(STANDARD_SUBJECTS.slice(0, 72), STANDARD_SUBJECTS);
  expect(added.map((s) => s.short)).toEqual(STANDARD_SUBJECTS.slice(72).map((s) => s.short));
});
