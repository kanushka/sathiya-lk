// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

// Punctuation and symbols only, never \p{M}: stripping marks would break Sinhala vowel signs.
const IGNORED = /[\s\p{P}\p{S}]+/gu;

function compact(s: string): string {
  return s.toLowerCase().replace(IGNORED, '');
}

export function matchesQuery(text: string | readonly string[], query: string): boolean {
  const tokens = query.split(/\s+/).map(compact).filter(Boolean);
  if (tokens.length === 0) return true;
  const hay = compact(typeof text === 'string' ? text : text.join(' '));
  return tokens.every((t) => hay.includes(t));
}
