// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { SheetCell, TimetableSheet } from '@sathiya/core';
import { describe, expect, it } from 'vitest';
import { pagedRows, printLayout, textHeight } from './printLayout';

const PAGE_HEIGHT = 481.5;
const AVAILABLE_WIDTH = 741;
const cell = (text: string, kind: SheetCell['kind'] = 'lesson'): SheetCell => ({ text, kind });
const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);

function week(columns: number, lesson: string, periods = 8, times = false): (SheetCell | null)[][] {
  return Array.from({ length: 5 }, (_, d) =>
    Array.from({ length: periods + 1 }, (_, i): (SheetCell | null)[] => {
      const day: SheetCell | null = i === 0 ? { text: `Day ${d}`, kind: 'period', rowSpan: periods + 1 } : null;
      const time = times ? [cell('07:45–08:25', 'period')] : [];
      if (i === 4 && times) return [day, cell('', 'band'), cell('10:15–10:45', 'band'), { text: 'Interval', kind: 'band', span: columns }, ...Array<null>(columns - 1).fill(null)];
      if (i === 4) return [day, { text: 'Interval', kind: 'band', span: columns + 1 }, ...Array<null>(columns).fill(null)];
      return [day, cell(String(i < 4 ? i + 1 : i), 'period'), ...time, ...Array.from({ length: columns }, () => cell(lesson))];
    }),
  ).flat();
}

const head = (label: string, columns: number, text: string): (SheetCell | null)[] => [cell(label, 'head'), cell('', 'head'), ...Array.from({ length: columns }, () => cell(text, 'head'))];

function gradeSheet(classes: number, lesson: string): TimetableSheet {
  return {
    name: 'Grade',
    rows: [[cell('Title', 'title')], [cell('Day', 'head'), cell('Period', 'head'), cell('Time', 'head'), ...Array.from({ length: classes }, () => cell('6A\nAGP', 'head'))], ...week(classes, lesson, 8, true)],
    columns: [12, 8, 13, ...Array<number>(classes).fill(20)],
    print: { titleRows: 2, titleCols: 3, orientation: 'landscape', daysPerPage: 2 },
  };
}

function teacherSheet(columnGroups: number[], subject = 'Sci'): TimetableSheet {
  const n = sum(columnGroups);
  return {
    name: 'Teachers',
    rows: [[cell('Title', 'title')], head('Teacher', n, '1 AGP'), head('Subject', n, subject), head('Class', n, '-'), ...week(n, '6A Maths')],
    columns: [14, 8, ...Array<number>(n).fill(16)],
    print: { titleRows: 4, titleCols: 2, orientation: 'landscape', daysPerPage: 1, columnGroups },
  };
}

const pageHeights = (sheet: TimetableSheet) => {
  const { heights, rowBreaks } = printLayout(sheet)!;
  const { titleRows } = sheet.print!;
  const edges = [titleRows, ...rowBreaks, heights.length];
  return edges.slice(1).map((end, i) => sum(heights.slice(0, titleRows)) + sum(heights.slice(edges[i], end)));
};

describe('printLayout for grade sheets', () => {
  it('prints Monday and Tuesday, Wednesday and Thursday, then Friday', () => {
    const layout = printLayout(gradeSheet(3, 'Maths\nAGP'))!;
    expect(layout.rowBreaks).toEqual([20, 38]);
    expect(layout.columnBreaks).toEqual([]);
    expect(layout.heights).toHaveLength(47);
  });

  it('fills a two-day page, so the next row cannot fit on it', () => {
    expect(pageHeights(gradeSheet(3, 'Maths\nAGP')).slice(0, 2)).toEqual([PAGE_HEIGHT, PAGE_HEIGHT]);
  });

  it.each([1, 2, 3, 4, 6])('keeps %i classes inside the page width', (classes) => {
    const { columns } = printLayout(gradeSheet(classes, 'Maths'))!;
    expect(sum(columns) * 7 * 0.75).toBeLessThanOrEqual(AVAILABLE_WIDTH);
  });

  it('moves classes past the sixth to another page', () => {
    expect(printLayout(gradeSheet(8, 'Maths'))!.columnBreaks).toEqual([9]);
  });

  it('uses smaller text only when the lessons need it', () => {
    expect(printLayout(gradeSheet(4, 'ගණිතය'))!.lessonSize).toBe(10);
    expect(printLayout(gradeSheet(3, 'ගණිතය\nKPR'))!.lessonSize).toBe(9);
  });

  it('prints one day per page when two do not fit at the smallest size', () => {
    const layout = printLayout(gradeSheet(3, 'Maths\nAGP\nArt\nNS'))!;
    expect(layout.rowBreaks).toEqual([11, 20, 29, 38]);
    expect(layout.lessonSize).toBe(10);
  });
});

describe('printLayout for the teacher sheet', () => {
  it('prints one day and seven teachers per page, with primary teachers apart', () => {
    const layout = printLayout(teacherSheet([20, 31]))!;
    expect(layout.rowBreaks).toEqual([13, 22, 31, 40]);
    expect(layout.columnBreaks).toEqual([9, 16, 22, 29, 36, 43, 50]);
    for (const height of pageHeights(teacherSheet([20, 31]))) expect(height).toBe(PAGE_HEIGHT);
  });

  it('keeps a page inside the width when every teacher has a long subject list', () => {
    const { columns } = printLayout(teacherSheet([7], 'Agri/Sci/PTS/AT/TfL'))!;
    expect(sum(columns) * 7 * 0.75).toBeLessThanOrEqual(AVAILABLE_WIDTH);
  });
});

describe('printLayout elsewhere', () => {
  it('leaves sheets without days alone', () => {
    const { daysPerPage: _, ...print } = gradeSheet(1, 'x').print!;
    expect(printLayout({ ...gradeSheet(1, 'x'), print })).toBeUndefined();
    expect(printLayout({ name: 's', rows: [[cell('x')]] })).toBeUndefined();
    expect(printLayout({ ...gradeSheet(1, 'x'), rows: gradeSheet(1, 'x').rows.slice(0, 2) })).toBeUndefined();
  });

  it('counts wrapped lines, and Sinhala lines as taller', () => {
    expect(textHeight('Maths', 100, 10)).toBeCloseTo(11.5);
    expect(textHeight('Information Communication Technology', 100, 10)).toBeGreaterThan(20);
    expect(textHeight('ගණිතය', 100, 10)).toBeCloseTo(14);
  });
});

const portrait = (sheet: TimetableSheet): TimetableSheet => ({ ...sheet, print: { ...sheet.print!, orientation: 'portrait', daysPerPage: 3 } });
const PORTRAIT_WIDTH = 537;
const PORTRAIT_HEIGHT = 777;

describe('printLayout in portrait', () => {
  it('prints Monday to Wednesday, then Thursday and Friday', () => {
    expect(printLayout(portrait(gradeSheet(4, 'Maths\nAGP')))!.rowBreaks).toEqual([29]);
    expect(printLayout(portrait(teacherSheet([10])))!.rowBreaks).toEqual([31]);
  });

  it('keeps every page inside the paper', () => {
    for (const sheet of [gradeSheet(4, 'ගණිතය\nKPR'), teacherSheet([20, 31]), teacherSheet([6], 'Agri/Sci/PTS/AT/TfL')].map(portrait)) {
      const { columns, columnBreaks } = printLayout(sheet)!;
      const cols = sheet.print!.titleCols;
      const edges = [cols, ...columnBreaks, columns.length];
      for (let i = 1; i < edges.length; i++) expect((sum(columns.slice(0, cols)) + sum(columns.slice(edges[i - 1], edges[i]))) * 7 * 0.75).toBeLessThanOrEqual(PORTRAIT_WIDTH);
      for (const height of pageHeights(sheet)) expect(height).toBeLessThanOrEqual(PORTRAIT_HEIGHT);
    }
  });

  it('shares teachers evenly, at most six across, so no page has one lonely column', () => {
    expect(printLayout(portrait(teacherSheet([13])))!.columnBreaks).toEqual([7, 11]);
  });

  it('prints fewer days per page when three do not fit', () => {
    expect(printLayout(portrait(gradeSheet(4, 'Maths\nAGP\nArt\nNS')))!.rowBreaks).toEqual([20, 38]);
  });
});

describe('pagedRows', () => {
  it('repeats the title and the interval on every page across', () => {
    const sheet = portrait(teacherSheet([12]));
    const width = 14;
    const wide = { ...sheet, rows: [[{ text: 'Title', kind: 'title', span: width } as SheetCell, ...Array<null>(width - 1).fill(null)], ...sheet.rows.slice(1)] };
    const rows = pagedRows(wide, printLayout(wide)!);
    expect(rows[0]!.flatMap((c, i) => (c?.text ? [[i, c.text]] : []))).toEqual([[2, 'Title'], [8, 'Title']]);
    const interval = rows[8]!;
    expect(interval.flatMap((c, i) => (c?.text ? [[i, c.text, c.span]] : []))).toEqual([[2, 'Interval', 6], [8, 'Interval', 6]]);
    expect(interval[1]).toMatchObject({ text: '', kind: 'band' });
    expect(interval).toHaveLength(width);
  });

  it('keeps the first column of a day that starts with a break', () => {
    const sheet = portrait(teacherSheet([12]));
    expect(pagedRows(sheet, printLayout(sheet)!)[4]![0]).toMatchObject({ text: 'Day 0', rowSpan: 9 });
  });

  it('leaves a sheet that is one page wide as it was', () => {
    const sheet = gradeSheet(3, 'Maths');
    expect(pagedRows(sheet, printLayout(sheet)!)).toEqual(sheet.rows);
  });
});

function classSheet(orientation: 'portrait' | 'landscape', list: number, lesson = 'ගණිතය', periods = 8): TimetableSheet {
  const wide = (text: string, kind: SheetCell['kind']): (SheetCell | null)[] => [{ text, kind, span: 6 }, null, null, null, null, null];
  const pair = (kind: SheetCell['kind']): (SheetCell | null)[] => [{ text: 'විෂය', kind, span: 3 }, null, null, { text: 'ගුරුවරයා', kind, span: 3 }, null, null];
  const grid = Array.from({ length: periods }, (_, i) => [cell(`${i + 1}\n07:45–08:30`, 'period'), ...Array.from({ length: 5 }, () => cell(lesson))]);
  const rows = [wide('School', 'school'), wide('Grade', 'title'), wide('2027', 'subtitle'), [], ['Period', 'a', 'b', 'c', 'd', 'e'].map((x) => cell(x, 'head')), ...grid];
  const start = rows.length + 3;
  return {
    name: 'c',
    rows: [...rows, ...(list ? [[], [], [], pair('head'), ...Array.from({ length: list }, () => pair('lesson'))] : [])],
    print: { titleRows: 3, titleCols: 0, orientation, pageStarts: list ? [start] : [] },
  };
}

describe('printLayout for one timetable per page', () => {
  const PAPER = { landscape: { width: 784, height: 530 }, portrait: { width: 537, height: 777 } };

  it.each(['landscape', 'portrait'] as const)('fits the timetable and its subject list on one %s page each', (orientation) => {
    const sheet = classSheet(orientation, 26);
    const { columns, heights, rowBreaks } = printLayout(sheet)!;
    expect(rowBreaks).toEqual([16]);
    expect(sum(columns) * 7 * 0.75).toBeLessThanOrEqual(PAPER[orientation].width);
    expect(sum(heights.slice(0, 16))).toBeLessThanOrEqual(PAPER[orientation].height);
    expect(sum(heights.slice(0, 3)) + sum(heights.slice(16))).toBeLessThanOrEqual(PAPER[orientation].height);
  });

  it('fills most of the landscape page with the timetable', () => {
    expect(sum(printLayout(classSheet('landscape', 0))!.heights)).toBeGreaterThan(450);
  });

  it('uses smaller text for a long list without shrinking the timetable', () => {
    const { rowSizes } = printLayout(classSheet('landscape', 34))!;
    expect(rowSizes![17]).toBeLessThan(rowSizes![6]!);
  });

  it('gives all row heights, including the empty ones', () => {
    const sheet = classSheet('landscape', 4);
    const { heights } = printLayout(sheet)!;
    expect(heights).toHaveLength(sheet.rows.length);
    expect(heights.every((h) => h > 0)).toBe(true);
  });
});
