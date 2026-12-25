// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { Orientation, SheetCell, TimetableSheet } from '@sathiya/core';

export interface PageMargins {
  left: number;
  right: number;
  top: number;
  bottom: number;
  header: number;
  footer: number;
}

export interface PrintLayout {
  /** Column widths in Excel character units. */
  columns: number[];
  /** Row heights in points. */
  heights: number[];
  lessonSize: number;
  /** Text size of labels, headings and breaks. */
  baseSize: number;
  /** Text size of each row, where rows differ. */
  rowSizes?: number[];
  /** Turns day names on their side to leave more width for lessons. */
  rotateDays?: boolean;
  /** In inches. Excel's normal margins when missing. */
  margins?: PageMargins;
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

const NARROW: PageMargins = { left: 0.4, right: 0.4, top: 0.4, bottom: 0.5, header: 0.2, footer: 0.2 };
// A4 inside the narrow margins, a little under so that small differences between programs do not spill a row or column.
const NARROW_PAGE: Record<Orientation, { width: number; height: number }> = { portrait: { width: 693, height: 738 }, landscape: { width: 1010, height: 510 } };
const PORTRAIT_SIZES = [BASE_SIZE, 9.5, 9, 8.5, 8, 7.5, 7];
const PORTRAIT_ROW_MIN = 12;
const PORTRAIT_BASE = 9;
const PORTRAIT_COLUMNS = 6;
const PORTRAIT_DAY = 35;
const PORTRAIT_PERIOD = { teachers: 35, grade: 64 };
const PORTRAIT_TIME = 84;
const PORTRAIT_TEACHER_MAX = 160;

const FITTED_SIZES = [12, 11, BASE_SIZE, 9, 8, 7];
const FITTED_TITLE: Partial<Record<SheetCell['kind'], number>> = { school: 21, title: 18, subtitle: 16 };
const FITTED_LABEL = 98;
const FITTED_PERIOD_MAX = 72;
const FITTED_ROW_MAX = 20;
const EMPTY_ROW = 6;
const PERIOD_PADDING = 3;
const TIGHT_PADDING = 1;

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

function evenChunks<T>(items: readonly T[], most: number): T[][] {
  const pages = Math.ceil(items.length / most);
  const small = Math.floor(items.length / pages);
  const larger = items.length - small * pages;
  let at = 0;
  return Array.from({ length: pages }, (_, i) => items.slice(at, (at += small + (i < larger ? 1 : 0))));
}

function columnPages(sheet: TimetableSheet, from: number, perPage: number, split = chunk): number[][] {
  const count = (sheet.columns?.length ?? 0) - from;
  const groups = sheet.print?.columnGroups ?? [count];
  let next = from;
  return groups.flatMap((n) => {
    const cols = Array.from({ length: n }, () => next++);
    return split(cols, perPage);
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

type Row = (SheetCell | null)[];

function rowNeed(row: Row, widths: readonly number[], size: (cell: SheetCell) => number): number {
  return Math.max(
    0,
    ...row.map((c, col) => (c && !c.rowSpan ? textHeight(c.text, sum(widths.slice(col, col + (c.span ?? 1))) * PIXEL, size(c)) : 0)),
  );
}

function landscapeWidths(sheet: TimetableSheet, pages: number[][], teacherSheet: boolean): number[] {
  const { titleRows, titleCols } = sheet.print!;
  const titleWidths = sheet.columns!.slice(0, titleCols).map((w) => w * PIXELS_PER_UNIT);
  const classesWidth = GRADE_PAGE_WIDTH - sum(titleWidths);
  return [
    ...titleWidths,
    ...(teacherSheet
      ? teacherWidths(pages, (col) => Math.max(0, ...sheet.rows.slice(1, titleRows).map((r) => r[col]?.text.length ?? 0)))
      : pages.flatMap((cols) => cols.map(() => Math.min(CLASS_WIDTH_MAX, Math.floor(classesWidth / cols.length))))),
  ];
}

function portraitWidths(pages: number[][], teacherSheet: boolean): number[] {
  const titleWidths = teacherSheet ? [PORTRAIT_DAY, PORTRAIT_PERIOD.teachers] : [PORTRAIT_DAY, PORTRAIT_PERIOD.grade, PORTRAIT_TIME];
  const room = NARROW_PAGE.portrait.width - sum(titleWidths);
  const most = teacherSheet ? PORTRAIT_TEACHER_MAX : CLASS_WIDTH_MAX;
  return [...titleWidths, ...pages.flatMap((cols) => cols.map(() => Math.min(most, Math.floor(room / cols.length))))];
}

function weekLayout(sheet: TimetableSheet, daysPerPage: number): PrintLayout | undefined {
  const { rows } = sheet;
  const { titleRows, titleCols, orientation, columnGroups } = sheet.print!;
  const dayStarts = rows.flatMap((r, i) => (i >= titleRows && r[0] ? [i] : []));
  if (!dayStarts.length) return undefined;

  const portrait = orientation === 'portrait';
  const teacherSheet = columnGroups !== undefined;
  const pages = portrait ? columnPages(sheet, titleCols, PORTRAIT_COLUMNS, evenChunks) : columnPages(sheet, titleCols, teacherSheet ? TEACHERS_PER_PAGE : CLASSES_PER_PAGE);
  const widths = portrait ? portraitWidths(pages, teacherSheet) : landscapeWidths(sheet, pages, teacherSheet);
  const baseSize = portrait ? PORTRAIT_BASE : BASE_SIZE;

  const [shortest, padding] = portrait ? [PORTRAIT_ROW_MIN, TIGHT_PADDING] : [LINE_HEIGHT, 0];
  const need = (row: Row, size: number) => Math.max(shortest, rowNeed(row, widths, (c) => (c.kind === 'lesson' ? size : baseSize)) + padding);
  const headBase = portrait ? [] : HEAD_HEIGHTS[teacherSheet ? 1 : 2]!;
  const headHeights = rows.slice(0, titleRows).map((r, i) => (i === 0 ? TITLE_HEIGHT : Math.ceil(Math.max(headBase[i - 1] ?? LINE_HEIGHT, need(r, baseSize)) / PIXEL) * PIXEL));
  const room = (portrait ? NARROW_PAGE.portrait.height : PAGE_HEIGHT) - sum(headHeights);

  const days = dayStarts.map((start, i) => Array.from({ length: (dayStarts[i + 1] ?? rows.length) - start }, (_, k) => start + k));
  const isLesson = (r: number) => /^\d+$/.test(rows[r]![1]?.text ?? '');
  const sizes = portrait ? PORTRAIT_SIZES : LESSON_SIZES;
  const options = [3, 2, 1].filter((n) => n <= daysPerPage).flatMap((perPage) => sizes.map((size) => ({ size, dayPages: chunk(days, perPage), perPage })));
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
    baseSize,
    rowBreaks: chosen.dayPages.slice(1).map((page) => page[0]![0]!),
    columnBreaks: pages.slice(1).map((cols) => cols[0]!),
    ...(portrait ? { rotateDays: true, margins: NARROW } : {}),
  };
}

function fittedLayout(sheet: TimetableSheet, pageStarts: readonly number[]): PrintLayout {
  const { rows } = sheet;
  const { titleRows, orientation } = sheet.print!;
  const page = NARROW_PAGE[orientation];
  const own = sheet.columns?.map((w) => w * PIXELS_PER_UNIT);
  const dayCount = Math.max(...rows.map((r) => r.length)) - 1;
  const widths = own
    ? own.map((w) => Math.floor((w * page.width) / sum(own)))
    : [FITTED_LABEL, ...Array.from({ length: dayCount }, () => Math.floor((page.width - FITTED_LABEL) / dayCount))];

  const need = (row: Row, size: number) => {
    if (!row.length) return EMPTY_ROW;
    const title = FITTED_TITLE[row[0]?.kind ?? 'none'];
    return title ?? rowNeed(row, widths, (c) => (c.kind === 'lesson' ? size : Math.min(size, BASE_SIZE))) + (row[0]?.kind === 'period' ? PERIOD_PADDING : TIGHT_PADDING);
  };
  const heights: number[] = [];
  const rowSizes: number[] = [];
  const titles = sum(rows.slice(0, titleRows).map((r) => need(r, BASE_SIZE)));
  const starts = [0, ...pageStarts];
  starts.forEach((start, i) => {
    const part = rows.slice(start, starts[i + 1]);
    const room = page.height - (start === 0 ? 0 : titles);
    const size = FITTED_SIZES.find((s) => sum(part.map((r) => need(r, s))) <= room) ?? FITTED_SIZES.at(-1)!;
    const needs = part.map((r) => need(r, size));
    const most = part.map((r, k) => {
      if (!r.length || FITTED_TITLE[r[0]?.kind ?? 'none']) return needs[k]!;
      return Math.max(needs[k]!, r[0]?.kind === 'period' ? FITTED_PERIOD_MAX : FITTED_ROW_MAX);
    });
    const spare = Math.max(0, room - sum(needs));
    const wanted = sum(most) - sum(needs);
    const share = wanted > 0 ? Math.min(1, spare / wanted) : 0;
    part.forEach((_, k) => {
      heights.push(Math.floor((needs[k]! + (most[k]! - needs[k]!) * share) / PIXEL) * PIXEL);
      rowSizes.push(size);
    });
  });
  return { columns: widths.map((w) => w / PIXELS_PER_UNIT), heights, lessonSize: rowSizes[0]!, baseSize: BASE_SIZE, rowSizes, rowBreaks: [...pageStarts], columnBreaks: [], margins: NARROW };
}

/** Sizes a sheet for A4. Undefined for a sheet with no print settings that say how to split it into pages. */
export function printLayout(sheet: TimetableSheet): PrintLayout | undefined {
  const { print, columns } = sheet;
  if (print?.pageStarts) return fittedLayout(sheet, print.pageStarts);
  return print?.daysPerPage && columns ? weekLayout(sheet, print.daysPerPage) : undefined;
}

/** Splits titles and breaks that run across the sheet, so each page across shows its own. */
export function pagedRows(sheet: TimetableSheet, layout: PrintLayout): Row[] {
  const { columnBreaks } = layout;
  if (!columnBreaks.length) return sheet.rows;
  const starts = [sheet.print?.titleCols ?? 0, ...columnBreaks];
  return sheet.rows.map((row) => {
    const at = row.findIndex((c, i) => c?.span !== undefined && i + c.span > columnBreaks[0]!);
    const wide = row[at];
    if (!wide?.span) return row;
    const { span, ...cell } = wide;
    const end = at + span;
    const out = [...row];
    for (let i = at; i < starts[0]!; i++) out[i] = { ...cell, text: '' };
    starts.forEach((start, i) => {
      const width = (starts[i + 1] ?? end) - start;
      out[start] = cell.kind === 'title' || width === 1 ? cell : { ...cell, span: width };
    });
    return out;
  });
}
