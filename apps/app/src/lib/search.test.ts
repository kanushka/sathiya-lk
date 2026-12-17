// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { describe, expect, it } from 'vitest';
import { matchesQuery } from './search';

describe('matchesQuery', () => {
  const label = 'Mr. A. G. P. J. Kumara · KV005';

  it('matches everything for a blank query', () => {
    expect(matchesQuery(label, '')).toBe(true);
    expect(matchesQuery(label, '   ')).toBe(true);
  });

  it('ignores dots, spaces and case', () => {
    for (const q of ['agpj', 'a g p j', 'A.G.P.J', 'mr agpj kumara', 'KUMARA', 'kv 005']) {
      expect(matchesQuery(label, q)).toBe(true);
    }
  });

  it('ignores Unicode punctuation', () => {
    for (const name of ['K—Gihan', 'K’Gihan', 'K–Gihan', '“K. Gihan”']) {
      expect(matchesQuery(name, 'kgihan')).toBe(true);
    }
    expect(matchesQuery('K. Gihan', 'k’gihan')).toBe(true);
  });

  it('matches tokens in any order', () => {
    expect(matchesQuery(label, 'kumara agpj')).toBe(true);
    expect(matchesQuery(label, 'kv005 kumara')).toBe(true);
  });

  it('needs every token to match', () => {
    expect(matchesQuery(label, 'kumara gihan')).toBe(false);
    expect(matchesQuery(label, 'kv040')).toBe(false);
  });

  it('searches across several fields', () => {
    expect(matchesQuery(['K. Gihan Kanchana', 'කේ. ගිහාන්', 'KV040'], 'gihan kv040')).toBe(true);
  });

  it('keeps Sinhala vowel signs', () => {
    expect(matchesQuery('ගිහාන් කාංචන', 'ගිහාන්')).toBe(true);
    expect(matchesQuery('ගිහාන් කාංචන', 'ගහන')).toBe(false);
  });
});
