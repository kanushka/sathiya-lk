// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { SHEET_COLUMNS, type Lang, type SheetCell, type SheetCellKind, type SheetText, type TimetableSheet, type ZonalText } from '@sathiya/core';
import type { i18n as I18n } from 'i18next';
import { pagedRows, printLayout, type PrintLayout } from './printLayout';
import { printFeature } from './printFeature';

export function exportedText(i18n: Pick<I18n, 'getFixedT'>, lang: Lang, at: Date): string {
  // Not Intl: some browsers have no Sinhala dates and fall back to English.
  const month = i18n.getFixedT(lang, 'common')(`months.${at.getMonth()}`);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${at.getDate()} ${month} ${at.getFullYear()}, ${pad(at.getHours())}:${pad(at.getMinutes())}`;
  return i18n.getFixedT(lang, 'print')('sheet.exported', { date });
}

export function sheetText(i18n: Pick<I18n, 'getFixedT'>, lang: Lang): SheetText {
  const t = i18n.getFixedT(lang, 'print');
  const tc = i18n.getFixedT(lang, 'common');
  const day = (d: number) => tc(`days.long.${d}`);
  return {
    days: [day(0), day(1), day(2), day(3), day(4)],
    period: tc('periods.period'),
    classTitle: (grade, name) => t('sheet.classTitle', { grade, name }),
    teacherTitle: (name, staffId) => t('sheet.teacherTitle', { name, staffId }),
    subtitle: (year) => t('sheet.subtitle', { year }),
    classTeacher: (name) => t('sheet.classTeacher', { name }),
    interval: (start, end) => t('sheet.interval', { start, end }),
    joined: (classes) => t('sheet.joined', { classes }),
    cellTime: (subject, time) => t('sheet.cellTime', { subject, time }),
    subject: t('sheet.subject'),
    teacher: t('sheet.teacher'),
  };
}

export function zonalText(i18n: Pick<I18n, 'getFixedT'>, lang: Lang): ZonalText {
  const t = i18n.getFixedT(lang, 'print');
  const tc = i18n.getFixedT(lang, 'common');
  const day = (d: number) => tc(`days.long.${d}`);
  return {
    days: [day(0), day(1), day(2), day(3), day(4)],
    day: t('zonal.day'),
    period: tc('periods.period'),
    time: t('zonal.time'),
    free: t('zonal.free'),
    interval: tc('periods.interval'),
    teacherListSheet: t('zonal.teacherListSheet'),
    teacherSheet: t('zonal.teacherSheet'),
    gradeSheet: (n) => t('zonal.gradeSheet', { n }),
    teacherListTitle: (year) => t('zonal.teacherListTitle', { year }).trim(),
    teacherTitle: (year) => t('zonal.teacherTitle', { year }).trim(),
    gradeTitle: (grade, year) => t('zonal.gradeTitle', { grade, year }).trim(),
    staffNo: t('zonal.staffNo'),
    name: t('zonal.name'),
    code: t('zonal.code'),
    teacher: t('zonal.teacher'),
    subject: t('zonal.subject'),
    classTeacher: t('zonal.classTeacher'),
  };
}

// Palette from tailwind.config.ts: navy, warning-soft, warning, surface-2, ink-soft, line.
const NAVY = '#14213D';
const BAND = '#FBF1DC';
const BAND_INK = '#7A5410';
const LABEL_FILL = '#F9FAFB';
const MUTED = '#5A6378';
const LINE = '#CDD1DA';
const HEX = /^#[0-9a-f]{6}$/i;

const grid = { borderStyle: 'thin', borderColor: LINE, wrap: true, alignVertical: 'center', align: 'center' } as const;

const styles: Record<SheetCellKind, object> = {
  school: { fontWeight: 'bold', fontSize: 14 },
  title: { fontWeight: 'bold', fontSize: 12 },
  subtitle: { textColor: MUTED },
  head: { ...grid, fontWeight: 'bold', textColor: '#FFFFFF', backgroundColor: NAVY },
  period: { ...grid, fontWeight: 'bold', backgroundColor: LABEL_FILL },
  lesson: grid,
  free: grid,
  none: { ...grid, backgroundColor: '#F3F4F6' },
  activity: { ...grid, textColor: BAND_INK, backgroundColor: BAND },
  band: { ...grid, fontWeight: 'bold', textColor: BAND_INK, backgroundColor: BAND },
};

const PLAIN_LINE = '#808080';
const OWN_SIZE: SheetCellKind[] = ['school', 'title', 'subtitle'];

function plainStyle(style: object): object {
  const { textColor: _text, backgroundColor: _fill, ...rest } = style as { textColor?: string; backgroundColor?: string; borderColor?: string };
  return rest.borderColor ? { ...rest, borderColor: PLAIN_LINE } : rest;
}

function fontSize(kind: SheetCellKind, layout: PrintLayout | undefined, row: number): { fontSize?: number } {
  if (!layout || OWN_SIZE.includes(kind)) return {};
  const lesson = layout.rowSizes?.[row] ?? layout.lessonSize;
  return { fontSize: kind === 'lesson' ? lesson : Math.min(layout.rowSizes ? lesson : layout.baseSize, layout.baseSize) };
}

function cell(c: SheetCell | null, row: number, layout?: PrintLayout, plain = false) {
  if (!c) return null;
  return {
    value: c.text,
    type: String,
    ...(plain ? plainStyle(styles[c.kind]) : styles[c.kind]),
    ...fontSize(c.kind, layout, row),
    ...(layout?.rotateDays && c.rowSpan ? { textRotation: 90 } : {}),
    ...(!plain && c.fill && HEX.test(c.fill) ? { backgroundColor: c.fill } : {}),
    ...(c.span ? { columnSpan: c.span } : {}),
    ...(c.rowSpan ? { rowSpan: c.rowSpan } : {}),
  };
}

const DAY_WIDTH = 26;
const DEFAULT_COLUMNS = [14, ...Array.from({ length: SHEET_COLUMNS - 1 }, () => DAY_WIDTH)];
// A column fits about two characters fewer than its width before Excel wraps the line.
const wrappedLines = (text: string, width: number) => text.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil([...line].length / (width - 2))), 0);

function rowHeight(row: (SheetCell | null)[], widthOf: (col: number) => number): number | undefined {
  const lines = Math.max(0, ...row.map((c, i) => (c && !c.span && !c.rowSpan ? wrappedLines(c.text, widthOf(i)) : 0)));
  return lines > 1 ? lines * 15 + 6 : undefined;
}

export interface WorkbookLook {
  /** Printed at the bottom left of every page, beside the page number. */
  footer?: string;
  /** Black text on white, with no fills. */
  plain?: boolean;
}

export async function timetableXlsx(sheets: TimetableSheet[], { footer, plain }: WorkbookLook = {}): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const layouts = sheets.map(printLayout);
  return writeXlsxFile(
    sheets.map((s, i) => {
      const layout = layouts[i];
      const columns = layout?.columns ?? s.columns;
      const widthOf = columns ? (col: number) => columns[col] ?? DAY_WIDTH : () => DAY_WIDTH;
      return {
        sheet: s.name,
        data: (layout ? pagedRows(s, layout) : s.rows).map((r, row) => {
          const height = layout ? layout.heights[row] : rowHeight(r, widthOf);
          if (!r.length && height) return [{ value: null, height }];
          return r.map((c) => {
            const out = cell(c, row, layout, plain);
            return out && height ? { ...out, height } : out;
          });
        }) as never,
        columns: (columns ?? DEFAULT_COLUMNS).map((width) => ({ width })),
        // The library writes 'portrait' too, but its types only list 'landscape'.
        orientation: (s.print?.orientation ?? 'landscape') as 'landscape',
        ...(s.print && s.columns ? { stickyRowsCount: s.print.titleRows, stickyColumnsCount: s.print.titleCols } : {}),
      };
    }),
    { features: [printFeature(sheets, layouts, footer)] },
  ).toBlob();
}

export function exportFileName(yearLabel: string, kind: 'classes' | 'teachers' | 'zonal'): string {
  const year = yearLabel.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'timetable';
  return `Sathiya-${year}-${kind}.xlsx`;
}
