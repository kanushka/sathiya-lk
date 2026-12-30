// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import * as core from '@sathiya/core';
import { ctx, entries } from '@sathiya/core/fixtures';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { strFromU8, unzipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithSchool } from '../../test/renderWithSchool';
import { downloadBlob } from '../import/template';
import { readImportFile } from '../import/readFile';
import { ExportModal } from './ExportModal';

vi.mock('@sathiya/core', async (orig) => {
  const actual = await orig<typeof import('@sathiya/core')>();
  return { ...actual, zonalSheets: vi.fn(actual.zonalSheets) };
});
vi.mock('../import/template', async (orig) => ({ ...(await orig<typeof import('../import/template')>()), downloadBlob: vi.fn() }));

const year = { id: 'y-2026', label: '2026', status: 'draft' as const };

beforeEach(() => {
  vi.mocked(downloadBlob).mockReset();
  vi.mocked(core.zonalSheets).mockClear();
});

function show(school = ctx, yr = year) {
  const onClose = vi.fn();
  renderWithSchool(<ExportModal ctx={school} entries={entries} year={yr} onClose={onClose} />, { ctx: school, entries });
  return { user: userEvent.setup(), onClose };
}

async function downloaded() {
  await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
  const [blob, name] = vi.mocked(downloadBlob).mock.calls[0]!;
  return { name, sheets: await readImportFile(new File([blob], name)) };
}

async function downloadedXml(file: string) {
  await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
  const [blob] = vi.mocked(downloadBlob).mock.calls[0]!;
  return strFromU8(unzipSync(new Uint8Array(await blob.arrayBuffer()))[file]!);
}

const group = (name: string) => within(screen.getByRole('radiogroup', { name }));

describe('ExportModal', () => {
  it('exports in the chosen language without changing the app language', async () => {
    const { user } = show();
    expect(group('Language').getByRole('radio', { name: 'English' })).toBeChecked();
    await user.click(group('Language').getByRole('radio', { name: 'සිංහල' }));
    await user.click(screen.getByRole('button', { name: 'Download' }));
    const { sheets } = await downloaded();
    expect(sheets[1]!.rows.flat()).toContain('සඳුදා');
    expect(screen.getByText('What to export')).toBeInTheDocument();
  });

  it('prints classes landscape and the zonal workbook portrait unless told otherwise', async () => {
    const { user } = show();
    const checked = () => group('Print layout').getByRole('radio', { checked: true }).textContent;
    expect(checked()).toBe('A4 landscape');
    await user.click(screen.getByRole('radio', { name: /For zonal office/ }));
    expect(checked()).toBe('A4 portrait');
    await user.click(group('Print layout').getByRole('radio', { name: 'A4 landscape' }));
    await user.click(screen.getByRole('button', { name: 'Download' }));
    expect(await downloadedXml('xl/worksheets/sheet2.xml')).toMatch(/<pageSetup [^>]*orientation="landscape"/);
  });

  it('exports portrait class sheets when chosen', async () => {
    const { user } = show();
    await user.click(group('Print layout').getByRole('radio', { name: 'A4 portrait' }));
    await user.click(screen.getByRole('button', { name: 'Download' }));
    const xml = await downloadedXml('xl/worksheets/sheet1.xml');
    expect(xml).toMatch(/<pageSetup [^>]*orientation="portrait"/);
    expect(xml).toMatch(/<oddFooter>&amp;LExported \d/);
  });

  it('keeps colours by default and drops them when plain is chosen', async () => {
    const { user } = show();
    expect(group('Colours').getByRole('radio', { name: 'Colour' })).toBeChecked();
    await user.click(group('Colours').getByRole('radio', { name: 'Plain' }));
    await user.click(screen.getByRole('button', { name: 'Download' }));
    expect(await downloadedXml('xl/styles.xml')).not.toContain('patternType="solid"');
  });

  it('lays a primary teacher on their own grade times', async () => {
    const { user } = show();
    await user.click(screen.getByRole('radio', { name: /Some teachers/ }));
    await user.click(screen.getByRole('combobox', { name: 'Teachers' }));
    await user.click(screen.getByRole('option', { name: /Wickramasinghe/ }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Download' }));
    expect((await downloaded()).sheets[0]!.rows.flat()).toContain('Interval · 10:20 – 10:40');
  });

  it('exports every class by default', async () => {
    const { user, onClose } = show();
    expect(screen.getByText('5 classes, one sheet each')).toBeInTheDocument();
    expect(screen.getByText('5 sheets')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Download' }));
    const { name, sheets } = await downloaded();
    expect(name).toBe('Sathiya-2026-classes.xlsx');
    expect(sheets.map((s) => s.name)).toEqual(['1A', '6A', '6B', '6C', '12A']);
    expect(onClose).toHaveBeenCalled();
  });

  it('exports every teacher', async () => {
    const { user } = show();
    await user.click(screen.getByRole('radio', { name: /All teachers/ }));
    expect(screen.getByText(`${ctx.teachers.length} sheets`)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Download' }));
    const { name, sheets } = await downloaded();
    expect(name).toBe('Sathiya-2026-teachers.xlsx');
    expect(sheets).toHaveLength(ctx.teachers.length);
  });

  it('exports the classes of the chosen grades and waits for a choice', async () => {
    const { user } = show();
    await user.click(screen.getByRole('radio', { name: /Classes in some grades/ }));
    expect(screen.getByText('0 sheets')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download' })).toBeDisabled();
    await user.click(screen.getByRole('combobox', { name: 'Grades' }));
    await user.click(screen.getByRole('option', { name: 'Grade 6' }));
    await user.keyboard('{Escape}');
    expect(screen.getByText('3 sheets')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Download' }));
    expect((await downloaded()).sheets.map((s) => s.name)).toEqual(['6A', '6B', '6C']);
  });

  it('exports the chosen teachers', async () => {
    const { user } = show();
    await user.click(screen.getByRole('radio', { name: /Some teachers/ }));
    await user.click(screen.getByRole('combobox', { name: 'Teachers' }));
    await user.click(screen.getByRole('option', { name: /N\. Perera/ }));
    await user.keyboard('{Escape}');
    expect(screen.getByText('1 sheet')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Download' }));
    const { sheets } = await downloaded();
    expect(sheets).toHaveLength(1);
    expect(sheets[0]!.name).toMatch(/Perera/);
  });

  describe('for zonal office', () => {
    const coded = { ...ctx, teachers: ctx.teachers.map((t, i) => ({ ...t, code: `T${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i]}` })) };

    it('offers the zonal choice', () => {
      show();
      expect(screen.getByRole('radio', { name: /For zonal office/ })).toBeInTheDocument();
    });

    it('downloads Sathiya-<year>-zonal.xlsx with every class and teacher', async () => {
      const { user } = show(coded);
      await user.click(screen.getByRole('radio', { name: /For zonal office/ }));
      await user.click(screen.getByRole('button', { name: 'Download' }));
      const { name, sheets } = await downloaded();
      expect(name).toBe('Sathiya-2026-zonal.xlsx');
      expect(sheets.map((s) => s.name)).toEqual(['Teachers', 'Teacher timetables', 'Grade 1', 'Grade 6', 'Grade 12']);
      const [input, opts] = vi.mocked(core.zonalSheets).mock.lastCall!;
      expect(input.snaps.classes).toHaveLength(coded.classes.length);
      expect(input.snaps.teachers).toHaveLength(coded.teachers.length);
      expect(opts.lang).toBe('en');
    });

    it('counts the sheets zonalSheets would produce', async () => {
      const { user } = show(coded);
      await user.click(screen.getByRole('radio', { name: /For zonal office/ }));
      const produced = vi.mocked(core.zonalSheets).mock.results.at(-1)!.value as unknown[];
      expect(screen.getByText(`${produced.length} sheets`)).toBeInTheDocument();
    });

    it('shows no warning until the zonal choice is selected', async () => {
      const clashing = { ...coded, teachers: coded.teachers.map((t, i) => (i < 2 ? { ...t, code: 'NS' } : t)) };
      const { user } = show(clashing);
      expect(screen.queryByText(/NS is used by/)).not.toBeInTheDocument();
      await user.click(screen.getByRole('radio', { name: /For zonal office/ }));
      expect(screen.getByText(/NS is used by/)).toBeInTheDocument();
    });

    it('warns about clashing codes but still downloads', async () => {
      const clashing = { ...coded, teachers: coded.teachers.map((t, i) => (i < 2 ? { ...t, code: 'NS' } : t)) };
      const { user } = show(clashing);
      await user.click(screen.getByRole('radio', { name: /For zonal office/ }));
      const names = clashing.teachers.slice(0, 2).map((x) => core.teacherDisplayName(x, 'en')).join(', ');
      expect(screen.getByText(`NS is used by ${names}`)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Fix on the Teachers page' })).toHaveAttribute('href', `/s/${ctx.school.id}/admin/teachers`);
      expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled();
      await user.click(screen.getByRole('button', { name: 'Download' }));
      expect((await downloaded()).name).toBe('Sathiya-2026-zonal.xlsx');
    });

    it('names a Sinhala-only teacher in the English warning', async () => {
      const sinhalaOnly = { ...coded, teachers: coded.teachers.map((t, i) => (i === 0 ? { ...t, code: '', name: '', nameSi: 'නිමල් සිල්වා', title: undefined } : t)) };
      const { user } = show(sinhalaOnly);
      await user.click(screen.getByRole('radio', { name: /For zonal office/ }));
      expect(screen.getByText('නිමල් සිල්වා has no short code. Their staff number is used instead.')).toBeInTheDocument();
    });

    it('lists teachers without a short code', async () => {
      const nameless = { ...coded, teachers: coded.teachers.map((t, i) => (i === 0 ? { ...t, code: '', name: '---' } : t)) };
      const shown = core.teacherDisplayName(nameless.teachers[0]!, 'en');
      const { user } = show(nameless);
      await user.click(screen.getByRole('radio', { name: /For zonal office/ }));
      expect(screen.getByText(`${shown} has no short code. Their staff number is used instead.`)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled();
    });
  });
});
