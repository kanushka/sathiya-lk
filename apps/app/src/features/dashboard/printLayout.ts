// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { SheetCell, TimetableSheet } from '@sathiya/core';

export interface PrintLayout {
  /** Column widths in Excel character units. */
  columns: number[];
  /** Row heights in points. */
  heights: number[];
  lessonSize: number;
  /** Last row before each page break, counted from 1. */
  rowBreaks: number[];
  /** Last column before each page break, counted from 1. */
  columnBreaks: number[];
}

export const BASE_SIZE = 10;
const LESSON_SIZES = [BASE_SIZE, 9, 8];

// A4 landscape at 100% inside Excel's normal margins is 487pt high. Filling it to under one row makes pages split at the same rows even where manual breaks are ignored.
const PAGE_HEIGHT = 481.5;
const TITLE_HEIGHT = 15;
const LINE_HEIGHT = 15;
const HEAD_HEIGHTS: Record<number, number[]> = { 1: [15, 22.5, 15], 2: [36] };
const PIXEL = 0.75;
const PIXELS_PER_UNIT = 7;
const CELL_PADDING = 5;
const WIDTH_MARGIN = 1.08;

const TEACHERS_PER_PAGE = 7;
const TEACHER_WIDTH = 112;
const TEACHER_WIDTH_MAX = 130;
const TEACHER_WIDTH_LONG_HEAD = 120;
const TEACHERS_WIDTH = TEACHERS_PER_PAGE * TEACHER_WIDTH;
const PAGE_COLUMNS_WIDTH = 832;
const LONG_HEAD = 15;

const CLASSES_PER_PAGE = 6;
const GRADE_PAGE_WIDTH = 970;
const CLASS_WIDTH_MAX = 408;

const COMPLEX = /[^\u0000-\u024f\u2000-\u206f]/;
const MARK = /[\p{Mn}\u200b-\u200d]/u;

// Average widths in ems, fitted to rendered Sinhala and Latin timetable text. A consonant after a joiner is drawn as a small attached stroke.
function textWidth(text: string, size: number): number {
  let em = 0;
  let joined = false;
  for (const ch of text) {
    if (/\p{Mc}/u.test(ch)) em += 0.4;
    else if (/\s/.test(ch)) em += 0.3;
    else if (/[A-Z]/.test(ch)) em += 0.68;
    else if (COMPLEX.test(ch)) em += MARK.test(ch) ? 0 : joined ? 0.2 : 0.63;
    else if (!MARK.test(ch)) em += 0.5;
    joined = ch === '\u200d';
  }
  return em * size * WIDTH_MARGIN;
}

export function textHeight(text: string, columnPoints: number, size: number): number {
  const room = columnPoints - CELL_PADDING;
  return text.split('\n').reduce((height, line) => {
    let lines = 1;
    let used = 0;
    for (const word of line.split(/(?<=[ /])/)) {
      const width = textWidth(word, size);
      if (used > 0 && used + width > room) {
        lines += 1;
        used = 0;
      }
      lines += Math.max(0, Math.ceil(width / room) - 1);
      used += width > room ? width % room : width;
    }
    return height + lines * size * (COMPLEX.test(line) ? 1.4 : 1.15);
  }, 0);
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
const chunk = <T>(items: readonly T[], size: number): T[][] => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

/** Shares the spare height evenly, in whole pixels, so the rows add up to exactly `total`. */
function stretch(needs: readonly number[], total: number): number[] {
  const pixels = needs.map((n) => Math.ceil(n / PIXEL));
  const spare = Math.max(0, Math.floor(total / PIXEL) - sum(pixels));
  const each = Math.floor(spare / pixels.length);
  const extra = spare - each * pixels.length;
  return pixels.map((p, i) => (p + each + (i < extra ? 1 : 0)) * PIXEL);
}

function columnPages(sheet: TimetableSheet, from: number, perPage: number): number[][] {
  const count = (sheet.columns?.length ?? 0) - from;
  const groups = sheet.print?.columnGroups ?? [count];
  let next = from;
  return groups.flatMap((n) => {
    const cols = Array.from({ length: n }, () => next++);
    return chunk(cols, perPage);
  });
}

function teacherWidths(pages: number[][], headLength: (col: number) => number): number[] {
  return pages.flatMap((cols, i) => {
    const short = i < pages.length - 1 && cols.length < TEACHERS_PER_PAGE;
    const width = short ? Math.min(TEACHER_WIDTH_MAX, Math.floor(TEACHERS_WIDTH / cols.length)) : TEACHER_WIDTH;
    let spare = PAGE_COLUMNS_WIDTH - width * cols.length;
    return cols.map((col) => {
      const more = TEACHER_WIDTH_LONG_HEAD - width;
      if (headLength(col) <= LONG_HEAD || more <= 0 || more > spare) return width;
      spare -= more;
      return TEACHER_WIDTH_LONG_HEAD;
    });
  });
}

/** Sizes a day-by-day sheet for A4 landscape. Undefined for a sheet that has no days to split into pages. */
export function printLayout(sheet: TimetableSheet): PrintLayout | undefined {
  const { print, columns, rows } = sheet;
  if (!print?.daysPerPage || !columns) return undefined;
  const { titleRows, titleCols } = print;
  const dayStarts = rows.flatMap((r, i) => (i >= titleRows && r[0] ? [i] : []));
  if (!dayStarts.length) return undefined;

  const teacherSheet = print.daysPerPage === 1;
  const pages = columnPages(sheet, titleCols, teacherSheet ? TEACHERS_PER_PAGE : CLASSES_PER_PAGE);
  const titleWidths = columns.slice(0, titleCols).map((w) => w * PIXELS_PER_UNIT);
  const classesWidth = GRADE_PAGE_WIDTH - sum(titleWidths);
  const widths = [
    ...titleWidths,
    ...(teacherSheet
      ? teacherWidths(pages, (col) => Math.max(0, ...rows.slice(1, titleRows).map((r) => r[col]?.text.length ?? 0)))
      : pages.flatMap((cols) => cols.map(() => Math.min(CLASS_WIDTH_MAX, Math.floor(classesWidth / cols.length))))),
  ];

  const need = (row: (SheetCell | null)[], size: number) =>
    Math.max(LINE_HEIGHT, ...row.map((c, col) => (c && col >= titleCols && !c.span && !c.rowSpan ? textHeight(c.text, widths[col]! * PIXEL, c.kind === 'lesson' ? size : BASE_SIZE) : 0)));

  const headBase = HEAD_HEIGHTS[teacherSheet ? 1 : 2]!;
  const headHeights = rows.slice(0, titleRows).map((r, i) => (i === 0 ? TITLE_HEIGHT : Math.ceil(Math.max(headBase[i - 1] ?? LINE_HEIGHT, need(r, BASE_SIZE)) / PIXEL) * PIXEL));
  const room = PAGE_HEIGHT - sum(headHeights);

  const days = dayStarts.map((start, i) => Array.from({ length: (dayStarts[i + 1] ?? rows.length) - start }, (_, k) => start + k));
  const isLesson = (r: number) => /^\d+$/.test(rows[r]![1]?.text ?? '');
  const options = [print.daysPerPage, 1].flatMap((perPage) => LESSON_SIZES.map((size) => ({ size, dayPages: chunk(days, perPage), perPage })));
  const fits = ({ size, dayPages }: (typeof options)[number]) => dayPages.every((page) => sum(page.flat().map((r) => need(rows[r]!, size))) <= room);
  const chosen = options.find(fits) ?? options.at(-1)!;

  const heights = [...headHeights];
  for (const page of chosen.dayPages) {
    const all = page.flat();
    const lessons = all.filter(isLesson);
    const others = all.filter((r) => !isLesson(r));
    for (const r of others) heights[r] = Math.ceil(need(rows[r]!, chosen.size) / PIXEL) * PIXEL;
    if (!lessons.length) continue;
    const total = (room * page.length) / chosen.perPage - sum(others.map((r) => heights[r]!));
    stretch(lessons.map((r) => need(rows[r]!, chosen.size)), total).forEach((h, i) => (heights[lessons[i]!] = h));
  }

  return {
    columns: widths.map((w) => w / PIXELS_PER_UNIT),
    heights,
    lessonSize: chosen.size,
    rowBreaks: chosen.dayPages.slice(1).map((page) => page[0]![0]!),
    columnBreaks: pages.slice(1).map((cols) => cols[0]!),
  };
}
