// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { TemplateRow } from '@sathiya/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/firebase', () => ({ db: {} }));
vi.mock('../../lib/callable', () => ({ call: vi.fn() }));
vi.mock('firebase/firestore', () => ({
  addDoc: vi.fn(),
  collection: vi.fn((_db: unknown, path: string) => ({ path })),
  doc: vi.fn((_db: unknown, ...path: string[]) => ({ path: path.join('/') })),
  writeBatch: vi.fn(),
}));

import { addDoc, writeBatch } from 'firebase/firestore';
import { call } from '../../lib/callable';
import { createTemplate, saveTemplateWithRemap, setDefaultTemplate } from './api';

const row = (start: string, end: string, extra: Partial<TemplateRow> = {}): TemplateRow => ({ type: 'period', start, end, ...extra });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('saveTemplateWithRemap', () => {
  it('sends a trimmed patch and leaves dryRun out by default', async () => {
    await saveTemplateWithRemap('s1', 't1', { name: ' Main ', mode: 'same', rows: [row('07:30', '08:10', { nameEn: 'x' })] });
    expect(call).toHaveBeenCalledWith('saveTemplate', {
      schoolId: 's1',
      templateId: 't1',
      patch: { name: 'Main', mode: 'same', rows: [row('07:30', '08:10')] },
    });
  });

  it('passes the token of the dry run', async () => {
    await saveTemplateWithRemap('s1', 't1', { name: 'Main', mode: 'same', rows: [] }, false, 'seen');
    expect(call).toHaveBeenCalledWith('saveTemplate', { schoolId: 's1', templateId: 't1', patch: { name: 'Main', mode: 'same', rows: [] }, checked: 'seen' });
  });

  it('cleans every weekday for per-day templates and passes dryRun', async () => {
    const rows = [row('07:30', '08:10')];
    const days = { 0: rows, 1: rows, 2: rows, 3: rows, 4: rows };
    await saveTemplateWithRemap('s1', 't1', { name: 'A', mode: 'perDay', rows, days }, true);
    const req = vi.mocked(call).mock.calls[0]![1] as { dryRun: boolean; patch: { days: Record<number, TemplateRow[]> } };
    expect(req.dryRun).toBe(true);
    expect(Object.keys(req.patch.days)).toEqual(['0', '1', '2', '3', '4']);
  });
});

describe('template writes', () => {
  it('creates a non-default template with trimmed name', async () => {
    await createTemplate('s1', ' Short day ', [row('07:30', '08:10')]);
    expect(addDoc).toHaveBeenCalledWith(
      { path: 'schools/s1/periodTemplates' },
      { name: 'Short day', isDefault: false, mode: 'same', rows: [row('07:30', '08:10')] },
    );
  });

  it('makes one template the default and unsets the others', async () => {
    const update = vi.fn();
    const commit = vi.fn().mockResolvedValue(undefined);
    vi.mocked(writeBatch).mockReturnValue({ update, commit } as never);
    await setDefaultTemplate('s1', 't2', ['t1', 't2']);
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenCalledWith({ path: 'schools/s1/periodTemplates/t1' }, { isDefault: false });
    expect(update).toHaveBeenCalledWith({ path: 'schools/s1/periodTemplates/t2' }, { isDefault: true });
    expect(commit).toHaveBeenCalledOnce();
  });
});
