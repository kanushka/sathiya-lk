// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { TimetableSheet } from '@sathiya/core';
import type { Feature } from 'write-excel-file/browser';
import {
  appendMarkupInsideElement,
  findElement,
  getCellAddress,
  getOrderOfSiblings,
  insertElementMarkupAccordingToOrderOfSiblings,
  replaceElement,
  sanitizeTextContent,
} from 'write-excel-file/utility';

type FileContent = File | Blob | ArrayBuffer;

const PAGE_COLUMNS = 10;

const columnLetter = (n: number) => getCellAddress(0, n - 1).replace(/\d+$/, '');

function printTitles(sheet: TimetableSheet): string | undefined {
  const { titleRows = 0, titleCols = 0 } = sheet.print ?? {};
  const name = `'${sheet.name.replace(/'/g, "''")}'`;
  const ranges = [titleCols > 0 && `${name}!$A:$${columnLetter(titleCols)}`, titleRows > 0 && `${name}!$1:$${titleRows}`].filter(Boolean);
  return ranges.length ? ranges.join(',') : undefined;
}

function pagesAcross(sheet: TimetableSheet): number | undefined {
  if (sheet.print?.orientation !== 'landscape') return undefined;
  const width = sheet.columns?.length ?? Math.max(0, ...sheet.rows.map((r) => r.length));
  return Math.max(1, Math.ceil((width - sheet.print.titleCols) / PAGE_COLUMNS));
}

export function printTitlesFeature(sheets: TimetableSheet[]): Feature<FileContent> {
  return {
    files: {
      transform: {
        'xl/workbook.xml': {
          transform(xml) {
            const names = sheets.flatMap((s, i) => {
              const ref = printTitles(s);
              return ref ? [`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${sanitizeTextContent(ref)}</definedName>`] : [];
            });
            if (!names.length) return xml;
            const markup = names.join('');
            const existing = findElement(xml, 'definedNames');
            if (!existing) return insertElementMarkupAccordingToOrderOfSiblings(xml, `<definedNames>${markup}</definedNames>`, getOrderOfSiblings('xl/workbook.xml', 'workbook')!, 'workbook');
            if (existing.selfClosingTag) return replaceElement(xml, existing, `<definedNames>${markup}</definedNames>`);
            return appendMarkupInsideElement(xml, existing, markup);
          },
        },
        'xl/worksheets/sheet{id}.xml': {
          transformElementAttributes(tagName, attributes, _index, _options, { sheetIndex }) {
            const across = tagName === 'pageSetup' ? pagesAcross(sheets[sheetIndex]!) : undefined;
            return across ? { ...attributes, fitToWidth: across, fitToHeight: 0 } : attributes;
          },
          transform(xml, _options, { sheetIndex }) {
            if (!pagesAcross(sheets[sheetIndex]!)) return xml;
            const fit = '<pageSetUpPr fitToPage="1"/>';
            const sheetPr = findElement(xml, 'sheetPr');
            if (!sheetPr) return insertElementMarkupAccordingToOrderOfSiblings(xml, `<sheetPr>${fit}</sheetPr>`, getOrderOfSiblings('xl/worksheets/sheet{id}.xml', 'worksheet')!, 'worksheet');
            return sheetPr.selfClosingTag ? replaceElement(xml, sheetPr, `<sheetPr>${fit}</sheetPr>`) : appendMarkupInsideElement(xml, sheetPr, fit);
          },
        },
      },
    },
  };
}
