// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { SheetCell, TimetableSheet } from '@sathiya/core';
import { describe, expect, it } from 'vitest';
import { printLayout, textHeight } from './printLayout';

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
