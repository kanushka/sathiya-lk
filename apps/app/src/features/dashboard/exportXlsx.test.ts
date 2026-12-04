// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { buildSnapshots, chooseSnapshots, timetableSheets } from '@sathiya/core';
import { ctx, entries } from '@sathiya/core/fixtures';
import { createI18n } from '@sathiya/i18n';
import { describe, expect, it } from 'vitest';
import { readImportFile } from '../import/readFile';
import { exportFileName, sheetText, timetableXlsx } from './exportXlsx';

const year = { id: 'y-2026', label: '2026', status: 'draft' as const };
const snaps = buildSnapshots(ctx, entries, year);

describe('timetableXlsx', () => {
  it('writes one sheet per class that reads back with the print-sheet grid', async () => {
    const i18n = createI18n('en');
    const chosen = chooseSnapshots(snaps, { kind: 'grades', grades: [6] });
    const blob = await timetableXlsx(timetableSheets(chosen, { lang: 'en', text: sheetText(i18n, 'en'), subjects: ctx.subjects }));
    const sheets = await readImportFile(new File([blob], 't.xlsx'));
    expect(sheets.map((s) => s.name)).toEqual(['6A', '6B', '6C']);
    const rows = sheets[1]!.rows.filter((r) => r.some((v) => v !== null));
    expect(rows[0]![0]).toBe('Siripura Central College');
    expect(rows[1]![0]).toBe('Grade 6 · 6B');
    expect(rows[3]).toEqual(['Period', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
    expect(rows[4]![0]).toBe('1\n07:45–08:30');
    expect(rows[4]![1]).toBe('Mathematics\nMrs. N. Perera');
    expect(rows[8]![0]).toBe('Interval · 10:30 – 10:50');
  });

  it('writes Sinhala day names and subjects in Sinhala', async () => {
    const i18n = createI18n('si');
    const chosen = chooseSnapshots(snaps, { kind: 'grades', grades: [6] });
    const sheets = timetableSheets({ classes: chosen.classes.slice(1, 2), teachers: [] }, { lang: 'si', text: sheetText(i18n, 'si'), subjects: ctx.subjects });
    const read = await readImportFile(new File([await timetableXlsx(sheets)], 't.xlsx'));
    const rows = read[0]!.rows.filter((r) => r.some((v) => v !== null));
    expect(rows[3]![1]).toBe('සඳුදා');
    expect(String(rows[4]![1]).split('\n')[0]).toBe('ගණිතය');
  });
});

describe('exportFileName', () => {
  it('keeps the year label file-safe', () => {
    expect(exportFileName('2026', 'classes')).toBe('Sathiya-2026-classes.xlsx');
    expect(exportFileName('2026/27 Term 1', 'teachers')).toBe('Sathiya-2026-27-Term-1-teachers.xlsx');
  });
});
