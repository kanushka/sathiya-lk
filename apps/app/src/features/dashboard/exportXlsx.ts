// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { SHEET_COLUMNS, type Lang, type SheetCell, type SheetCellKind, type SheetText, type TimetableSheet } from '@sathiya/core';
import type { i18n as I18n } from 'i18next';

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
    group: t('sheet.group'),
    groupWith: (classes) => t('sheet.groupWith', { classes }),
    joined: (classes) => t('sheet.joined', { classes }),
    joinedWithTeacher: (classes, teacher) => t('sheet.joinedWithTeacher', { classes, teacher }),
    cellTime: (subject, time) => t('sheet.cellTime', { subject, time }),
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

function cell(c: SheetCell | null) {
  if (!c) return null;
  return {
    value: c.text,
    type: String,
    ...styles[c.kind],
    ...(c.fill && HEX.test(c.fill) ? { backgroundColor: c.fill } : {}),
    ...(c.span ? { columnSpan: c.span } : {}),
  };
}

const DAY_WIDTH = 26;
// A width-26 column fits about 24 characters before Excel wraps the line.
const wrappedLines = (text: string) => text.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil([...line].length / (DAY_WIDTH - 2))), 0);

function rowHeight(row: (SheetCell | null)[]): number | undefined {
  const lines = Math.max(0, ...row.map((c) => (c && !c.span ? wrappedLines(c.text) : 0)));
  return lines > 1 ? lines * 15 + 6 : undefined;
}

export async function timetableXlsx(sheets: TimetableSheet[]): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const columns = [{ width: 14 }, ...Array.from({ length: SHEET_COLUMNS - 1 }, () => ({ width: DAY_WIDTH }))];
  return writeXlsxFile(
    sheets.map((s) => ({
      sheet: s.name,
      data: s.rows.map((r) => {
        const height = rowHeight(r);
        return r.map((c) => {
          const out = cell(c);
          return out && height ? { ...out, height } : out;
        });
      }) as never,
      columns,
      orientation: 'landscape' as const,
    })),
  ).toBlob();
}

export function exportFileName(yearLabel: string, kind: 'classes' | 'teachers'): string {
  const year = yearLabel.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'timetable';
  return `Sathiya-${year}-${kind}.xlsx`;
}
