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
import type { PrintLayout } from './printLayout';

type FileContent = File | Blob | ArrayBuffer;

const columnLetter = (n: number) => getCellAddress(0, n - 1).replace(/\d+$/, '');

function printTitles(sheet: TimetableSheet): string | undefined {
  const { titleRows = 0, titleCols = 0 } = sheet.print ?? {};
  const name = `'${sheet.name.replace(/'/g, "''")}'`;
  const ranges = [titleCols > 0 && `${name}!$A:$${columnLetter(titleCols)}`, titleRows > 0 && `${name}!$1:$${titleRows}`].filter(Boolean);
  return ranges.length ? ranges.join(',') : undefined;
}

function pageBreaks(layout: PrintLayout): string {
  const markup = (tag: string, ids: number[], max: number) =>
    ids.length ? `<${tag} count="${ids.length}" manualBreakCount="${ids.length}">${ids.map((id) => `<brk id="${id}" max="${max}" man="1"/>`).join('')}</${tag}>` : '';
  return markup('rowBreaks', layout.rowBreaks, 16383) + markup('colBreaks', layout.columnBreaks, 1048575);
}

export function printTitlesFeature(sheets: TimetableSheet[], layouts: (PrintLayout | undefined)[]): Feature<FileContent> {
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
          transform(xml, _options, { sheetIndex }) {
            const layout = layouts[sheetIndex];
            const breaks = layout ? pageBreaks(layout) : '';
            return breaks ? insertElementMarkupAccordingToOrderOfSiblings(xml, breaks, getOrderOfSiblings('xl/worksheets/sheet{id}.xml', 'worksheet')!, 'worksheet') : xml;
          },
        },
      },
    },
  };
}
