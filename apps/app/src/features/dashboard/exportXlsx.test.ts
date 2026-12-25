// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { buildSnapshots, chooseSnapshots, timetableSheets, zonalSheets, type SheetCell, type TimetableSheet, type ZonalText } from '@sathiya/core';
import { ctx, entries } from '@sathiya/core/fixtures';
import { createI18n } from '@sathiya/i18n';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { readImportFile } from '../import/readFile';
import { exportedText, exportFileName, sheetText, timetableXlsx, zonalText as zonalTextFor } from './exportXlsx';

const year = { id: 'y-2026', label: '2026', status: 'draft' as const };
const snaps = buildSnapshots(ctx, entries, year);

describe('timetableXlsx', () => {
  it('writes one sheet per class that reads back with the print-sheet grid', async () => {
    const i18n = createI18n('en');
    const chosen = chooseSnapshots(snaps, { kind: 'grades', grades: [6] });
    const blob = await timetableXlsx(timetableSheets(chosen, { lang: 'en', text: sheetText(i18n, 'en'), subjects: ctx.subjects, teachers: ctx.teachers, entries }));
    const sheets = await readImportFile(new File([blob], 't.xlsx'));
    expect(sheets.map((s) => s.name)).toEqual(['6A', '6B', '6C']);
    const rows = sheets[1]!.rows.filter((r) => r.some((v) => v !== null));
    expect(rows[0]![0]).toBe('Siripura Central College');
    expect(rows[1]![0]).toBe('Grade 6 · 6B');
    expect(rows[3]).toEqual(['Period', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
    expect(rows[4]![0]).toBe('1\n07:45–08:30');
    expect(rows[4]![1]).toBe('Mathematics');
    expect(rows[8]![0]).toBe('Interval · 10:30 – 10:50');
    const head = rows.findIndex((r) => r[0] === 'Subject');
    expect(rows[head]![3]).toBe('Teacher');
    expect(rows[head + 1]!.filter((v) => v !== null)).toEqual(['Mathematics', 'Mrs. N. Perera']);
  });

  it('writes Sinhala day names and subjects in Sinhala', async () => {
    const i18n = createI18n('si');
    const chosen = chooseSnapshots(snaps, { kind: 'grades', grades: [6] });
    const sheets = timetableSheets({ classes: chosen.classes.slice(1, 2), teachers: [] }, { lang: 'si', text: sheetText(i18n, 'si'), subjects: ctx.subjects, teachers: ctx.teachers, entries });
    const read = await readImportFile(new File([await timetableXlsx(sheets)], 't.xlsx'));
    const rows = read[0]!.rows.filter((r) => r.some((v) => v !== null));
    expect(rows[3]![1]).toBe('සඳුදා');
    expect(String(rows[4]![1]).split('\n')[0]).toBe('ගණිතය');
  });
});

const zonalText: ZonalText = {
  days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  day: 'Day',
  period: 'Period',
  time: 'Time',
  free: 'Free',
  interval: 'Interval',
  teacherListSheet: 'Teachers',
  teacherSheet: 'Teacher timetables',
  gradeSheet: (g) => `Grade ${g}`,
  teacherListTitle: (y) => `Teachers ${y}`,
  teacherTitle: (y) => `Teacher timetables ${y}`,
  gradeTitle: (g, y) => `Grade ${g} ${y}`,
  staffNo: 'No.',
  name: 'Name',
  code: 'Code',
  teacher: 'Teacher',
  subject: 'Subject',
  classTeacher: 'Class teacher',
};

async function unzip(sheets: TimetableSheet[], look?: Parameters<typeof timetableXlsx>[1]): Promise<Record<string, string>> {
  const files = unzipSync(new Uint8Array(await (await timetableXlsx(sheets, look)).arrayBuffer()));
  return Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, strFromU8(bytes)]));
}

describe('zonal workbook', () => {
  const zonal = zonalSheets({ ctx, entries, snaps }, { lang: 'en', text: zonalText });

  it('writes print titles for sheets that set print', async () => {
    const workbook = (await unzip(zonal))['xl/workbook.xml']!;
    expect(workbook).toContain(`<definedName name="_xlnm.Print_Titles" localSheetId="1">'Teacher timetables'!$A:$B,'Teacher timetables'!$1:$4</definedName>`);
    expect(workbook).toContain(`<definedName name="_xlnm.Print_Titles" localSheetId="0">'Teachers'!$1:$4</definedName>`);
    expect(workbook).toContain(`<definedName name="_xlnm.Print_Titles" localSheetId="2">'Grade 1'!$A:$C,'Grade 1'!$1:$2</definedName>`);
  });

  it('doubles apostrophes in sheet names', async () => {
    const workbook = (await unzip([{ name: "Kandy's", rows: [[{ text: 'x', kind: 'lesson' }]], print: { titleRows: 1, titleCols: 1, orientation: 'portrait' } }]))['xl/workbook.xml']!;
    expect(workbook).toContain(`localSheetId="0">'Kandy''s'!$A:$A,'Kandy''s'!$1:$1</definedName>`);
  });

  it('definedNames sits after sheets', async () => {
    const workbook = (await unzip(zonal))['xl/workbook.xml']!;
    const at = workbook.indexOf('<definedNames>');
    expect(at).toBeGreaterThan(workbook.indexOf('</sheets>'));
    if (workbook.includes('<calcPr')) expect(at).toBeLessThan(workbook.indexOf('<calcPr'));
    expect(workbook.match(/<definedNames/g)).toHaveLength(1);
  });

  it('rowSpan becomes a merged range', async () => {
    const monday = zonal[1]!.rows[4]![0]!;
    expect(monday.rowSpan).toBe(9);
    expect((await unzip(zonal))['xl/worksheets/sheet2.xml']).toContain('<mergeCell ref="A5:A13"/>');
  });

  it('sheets keep their own column widths and orientation', async () => {
    const files = await unzip(zonal);
    const list = files['xl/worksheets/sheet1.xml']!;
    const week = files['xl/worksheets/sheet2.xml']!;
    expect(list).toMatch(/<pageSetup [^>]*orientation="portrait"/);
    expect(week).toMatch(/<pageSetup [^>]*orientation="landscape"/);
    expect(Number(/<col min="2" max="2" width="([\d.]+)"/.exec(list)![1])).toBeCloseTo(61.4, 1);
    expect(week).toContain('<col min="2" max="2" width="8" customWidth="1"/>');
    expect(week).toContain('<pane ySplit="4" xSplit="2" topLeftCell="C5" activePane="bottomRight" state="frozen"/>');
    expect(list).toContain('<pane ySplit="4" xSplit="0" topLeftCell="A5" activePane="bottomRight" state="frozen"/>');
  });

  it('prints at full size with manual page breaks between days', async () => {
    const files = await unzip(zonal);
    const week = files['xl/worksheets/sheet2.xml']!;
    expect(week).toContain('<rowBreaks count="4" manualBreakCount="4"><brk id="13" max="16383" man="1"/><brk id="22" max="16383" man="1"/>');
    expect(week.indexOf('<rowBreaks')).toBeGreaterThan(week.indexOf('<pageSetup'));
    expect(files['xl/worksheets/sheet3.xml']).toContain('<rowBreaks count="2" manualBreakCount="2">');
    expect(files['xl/worksheets/sheet1.xml']).not.toContain('<rowBreaks');
    for (const xml of Object.values(files)) expect(xml).not.toMatch(/fitTo(Page|Width)/);
  });

  it('leaves sheets without print settings alone', async () => {
    const files = await unzip([{ name: 's', rows: [[{ text: 'x', kind: 'lesson' }]] }]);
    expect(files['xl/workbook.xml']).not.toContain('<definedName ');
    expect(files['xl/worksheets/sheet1.xml']).toMatch(/<pageSetup [^>]*orientation="landscape"/);
    expect(files['xl/worksheets/sheet1.xml']).toContain('<col min="1" max="1" width="14" customWidth="1"/>');
    expect(files['xl/worksheets/sheet1.xml']).not.toContain('<pane');
    expect(files['xl/worksheets/sheet1.xml']).not.toContain('fitToPage');
  });
});

describe('printed pages', () => {
  const i18n = createI18n('en');
  const classes = (orientation: 'portrait' | 'landscape') =>
    timetableSheets(chooseSnapshots(snaps, { kind: 'grades', grades: [6] }), { lang: 'en', text: sheetText(i18n, 'en'), subjects: ctx.subjects, teachers: ctx.teachers, entries, orientation });
  const first = 'xl/worksheets/sheet1.xml';
  const week = 'xl/worksheets/sheet2.xml';

  it('prints class sheets on A4 with the list on its own page and narrow margins', async () => {
    const xml = (await unzip(classes('portrait')))[week]!;
    expect(xml).toMatch(/<pageSetup [^>]*paperSize="9"[^>]*orientation="portrait"|<pageSetup [^>]*orientation="portrait"[^>]*paperSize="9"/);
    expect(xml).toContain('<rowBreaks count="1" manualBreakCount="1"><brk id="17" max="16383" man="1"/></rowBreaks>');
    expect(xml.match(/<pageMargins /g)).toHaveLength(1);
    expect(xml).toMatch(/<pageMargins [^>]*left="0.4"/);
    expect(xml).not.toContain('<pane');
    expect((await unzip(classes('landscape')))[week]).toMatch(/<pageSetup [^>]*orientation="landscape"/);
  });

  it('sets a height on empty rows, so the page adds up', async () => {
    expect((await unzip(classes('landscape')))[week]).toMatch(/<row r="4" ht="6" customHeight="1"/);
  });

  it('puts the export time and page number in the footer of every sheet', async () => {
    const files = await unzip([...classes('landscape'), ...zonalSheets({ ctx, entries, snaps }, { lang: 'en', text: zonalText })], { footer: 'Exported 25 Dec & on' });
    const sheets = Object.entries(files).filter(([name]) => /worksheets\/sheet\d+\.xml$/.test(name));
    expect(sheets.length).toBeGreaterThan(4);
    for (const [name, xml] of sheets) {
      expect(xml, name).toContain('<headerFooter><oddFooter>&amp;LExported 25 Dec &amp;&amp; on&amp;R&amp;P / &amp;N</oddFooter></headerFooter>');
      expect(xml.indexOf('<headerFooter')).toBeGreaterThan(xml.indexOf('<pageSetup'));
      if (xml.includes('<rowBreaks')) expect(xml.indexOf('<headerFooter')).toBeLessThan(xml.indexOf('<rowBreaks'));
    }
  });

  it('turns day names on their side in portrait', async () => {
    const styles = async (orientation: 'portrait' | 'landscape') => (await unzip(zonalSheets({ ctx, entries, snaps }, { lang: 'en', text: zonalText, orientation })))['xl/styles.xml'];
    expect(await styles('portrait')).toContain('textRotation="90"');
    expect(await styles('landscape')).not.toContain('textRotation');
  });

  it('writes no fill and only black text when plain', async () => {
    const colours = (xml: string) => [...new Set([...xml.matchAll(/<fgColor rgb="([^"]+)"|<color rgb="([^"]+)"/g)].map((m) => m[1] ?? m[2]))];
    const coloured = (await unzip(classes('landscape')))['xl/styles.xml']!;
    expect(coloured).toMatch(/patternType="solid"/);
    const plain = (await unzip(classes('landscape'), { plain: true }))['xl/styles.xml']!;
    expect(plain).not.toMatch(/patternType="solid"/);
    expect(plain).toContain('<b/>');
    const borders = plain.slice(plain.indexOf('<borders'), plain.indexOf('</borders>'));
    expect(borders).toContain('style="thin"');
    expect(borders).not.toContain('rgb=');
    expect(colours(plain.slice(plain.indexOf('<fonts'), plain.indexOf('</fonts>')))).toEqual([]);
    expect((await unzip(classes('landscape'), { plain: true }))[first]).toContain('customHeight');
  });

  it('writes the export time in both languages', () => {
    const at = new Date(2026, 11, 25, 9, 38);
    expect(exportedText(createI18n('si'), 'en', at)).toBe('Exported 25 December 2026, 09:38');
    expect(exportedText(createI18n('en'), 'si', at)).toBe(`අපනයනය කළ දිනය 25 ${createI18n('si').t('common:months.11')} 2026, 09:38`);
  });
});

describe('row heights', () => {
  it('makes room for a long subject name that wraps', async () => {
    const written: { data: { height?: number }[][] }[][] = [];
    vi.doMock('write-excel-file/browser', async (orig) => {
      const real = await orig<typeof import('write-excel-file/browser')>();
      return { default: ((sheets: never) => (written.push(sheets), real.default(sheets))) as unknown as typeof real.default };
    });
    const { timetableXlsx: write } = await import('./exportXlsx');
    const lesson = (text: string): SheetCell => ({ text, kind: 'lesson' });
    await write([{ name: 's', rows: [[lesson('Maths\nMrs. N. Perera')], [lesson('Information & Communication Technology\nMr. A. Jayasuriya')]] }]);
    await write([{ name: 'z', rows: [[{ text: 'Monday', kind: 'period', rowSpan: 2 }, lesson('6A Mathematics')], [null, lesson('6A Art')]], columns: [14, 12] }]);
    vi.doUnmock('write-excel-file/browser');
    const [short, long] = written[0]![0]!.data;
    expect(short![0]!.height).toBe(36);
    expect(long![0]!.height).toBe(51);
    const [wraps, fits] = written[1]![0]!.data;
    expect(wraps![1]!.height).toBe(36);
    expect(fits![1]!.height).toBeUndefined();
  });
});

describe('zonalText', () => {
  it('supplies every field in both languages', () => {
    for (const lang of ['en', 'si'] as const) {
      const text = zonalTextFor(createI18n(lang), lang);
      expect(text.days).toHaveLength(5);
      for (const [key, value] of Object.entries(text)) {
        if (typeof value !== 'string') continue;
        expect(value, key).not.toBe('');
        expect(value, key).not.toContain('zonal.');
        expect(value, key).not.toBe(key);
      }
      const dynamic = [text.gradeSheet(6), text.teacherListTitle('2026'), text.teacherTitle('2026'), text.gradeTitle(6, '2026')];
      for (const value of dynamic) expect(value).not.toMatch(/zonal\./);
      expect(text.gradeSheet(6)).toContain('6');
    }
  });

  it('trims titles when the year label is empty', () => {
    const text = zonalTextFor(createI18n('en'), 'en');
    expect(text.teacherListTitle('')).toBe('Teacher list');
    expect(text.teacherTitle('')).toBe('Teacher timetables');
    expect(text.gradeTitle(6, '')).toBe('Grade 6 timetable');
    expect(text.gradeTitle(6, '2026')).toBe('Grade 6 timetable 2026');
  });
});

describe('exportFileName', () => {
  it('keeps the year label file-safe', () => {
    expect(exportFileName('2026', 'classes')).toBe('Sathiya-2026-classes.xlsx');
    expect(exportFileName('2026', 'zonal')).toBe('Sathiya-2026-zonal.xlsx');
    expect(exportFileName('2026/27 Term 1', 'teachers')).toBe('Sathiya-2026-27-Term-1-teachers.xlsx');
  });
});
