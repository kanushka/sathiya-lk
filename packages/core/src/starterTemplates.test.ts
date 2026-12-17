// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { describe, expect, it } from 'vitest';
import { PRIMARY_STARTER_TEMPLATES, primaryStarterTemplates } from './starterTemplates';
import { validateTemplate } from './templateValidate';

describe('primaryStarterTemplates', () => {
  it('passes template validation', () => {
    for (const t of PRIMARY_STARTER_TEMPLATES) expect(validateTemplate(t)).toEqual([]);
  });

  it('picks the templates whose grades the school teaches', () => {
    expect(primaryStarterTemplates([6, 7, 8]).map((t) => t.name)).toEqual([]);
    expect(primaryStarterTemplates([1, 2, 3, 4, 5]).map((t) => t.name)).toEqual(['Grades 1–2', 'Grades 3–4', 'Grade 5']);
    expect(primaryStarterTemplates([4, 5, 6]).map((t) => t.name)).toEqual(['Grades 3–4', 'Grade 5']);
  });

  it('drops the grades field and is never the default', () => {
    for (const t of primaryStarterTemplates([1, 2, 3, 4, 5])) {
      expect(t).not.toHaveProperty('grades');
      expect(t.isDefault).toBe(false);
    }
  });
});
