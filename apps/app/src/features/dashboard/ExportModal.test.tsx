// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { ctx, entries } from '@sathiya/core/fixtures';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithSchool } from '../../test/renderWithSchool';
import { downloadBlob } from '../import/template';
import { readImportFile } from '../import/readFile';
import { ExportModal } from './ExportModal';

vi.mock('../import/template', async (orig) => ({ ...(await orig<typeof import('../import/template')>()), downloadBlob: vi.fn() }));

const year = { id: 'y-2026', label: '2026', status: 'draft' as const };

beforeEach(() => vi.mocked(downloadBlob).mockReset());

function show() {
  const onClose = vi.fn();
  renderWithSchool(<ExportModal ctx={ctx} entries={entries} year={year} onClose={onClose} />, { ctx, entries });
  return { user: userEvent.setup(), onClose };
}

async function downloaded() {
  await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
  const [blob, name] = vi.mocked(downloadBlob).mock.calls[0]!;
  return { name, sheets: await readImportFile(new File([blob], name)) };
}

describe('ExportModal', () => {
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
});
