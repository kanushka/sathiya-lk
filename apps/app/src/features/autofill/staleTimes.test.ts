// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { C, ctx, TPL } from '@sathiya/core/fixtures';
import { describe, expect, it } from 'vitest';
import { periodTimesChanged } from './staleTimes';

describe('periodTimesChanged', () => {
  it('ignores a reload and a rename', () => {
    expect(periodTimesChanged(ctx, structuredClone(ctx))).toBe(false);
    expect(periodTimesChanged(ctx, { ...ctx, templates: ctx.templates.map((t) => ({ ...t, name: 'x' })) })).toBe(false);
  });
  it('sees a class moved to another template', () => {
    expect(periodTimesChanged(ctx, { ...ctx, classes: ctx.classes.map((c) => (c.id === C.c1a ? { ...c, templateId: TPL.default } : c)) })).toBe(true);
  });
  it('sees new times in the template itself', () => {
    expect(periodTimesChanged(ctx, { ...ctx, templates: ctx.templates.map((t) => (t.id === TPL.primary ? { ...t, rows: t.rows.slice(1) } : t)) })).toBe(true);
  });
});
