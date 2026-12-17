// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { TEACHER_TITLES, type Teacher } from './types';

export function formatStaffId(prefix: string, n: number): string {
  return `${prefix}${String(n).padStart(3, '0')}`;
}

export function isValidStaffId(prefix: string, id: string): boolean {
  return /^[A-Z]{2,5}$/.test(prefix) && id.startsWith(prefix) && /^\d{3}$/.test(id.slice(prefix.length));
}

export function nextStaffNumber(existing: string[], prefix: string): number {
  let max = 0;
  for (const id of existing) {
    if (isValidStaffId(prefix, id)) max = Math.max(max, Number(id.slice(prefix.length)));
  }
  return max + 1;
}

const isInitial = (w: string) => /^[A-Za-z]$/.test(w) || /^([A-Za-z]\.)+[A-Za-z]?$/.test(w);

export function suggestStaffPrefix(name: string): string {
  const words = name
    .trim()
    .replace(/^[A-Za-z]{1,4}\s*\/\s*/, '')
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w) && !isInitial(w));
  if (words.length === 0) return '';
  const prefix =
    words.length === 1
      ? words[0]!.replace(/[^A-Za-z]/g, '').slice(0, 3)
      : words
          .slice(0, 4)
          .map((w) => w[0])
          .join('');
  return prefix.length >= 2 ? prefix.toUpperCase() : '';
}

export const TEACHER_CODE_RE = /^[A-Z]{1,8}$/;

const titleWords = new Set(TEACHER_TITLES.map((t) => t.replace(/\./g, '').toLowerCase()));

export function suggestTeacherCode(name: string): string {
  const words = name.trim().split(/\s+/);
  let start = 0;
  while (start < words.length && titleWords.has(words[start]!.replace(/\./g, '').toLowerCase())) start++;
  return words
    .slice(start)
    .join(' ')
    .split(/[\s.]+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .map((w) => w[0]!)
    .join('')
    .slice(0, 8)
    .toUpperCase();
}

export function teacherCode(t: Pick<Teacher, 'code' | 'name'>): string {
  return t.code || suggestTeacherCode(t.name);
}

export function staffNumber(prefix: string, staffId: string): string {
  const rest = staffId.slice(prefix.length);
  if (!staffId.startsWith(prefix) || !/^\d+$/.test(rest)) return staffId;
  return String(Number(rest));
}

export function codeClashes(
  teachers: readonly Pick<Teacher, 'id' | 'code' | 'name'>[],
): { code: string; teacherIds: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const t of teachers) {
    const code = teacherCode(t).toUpperCase();
    if (!code) continue;
    const ids = groups.get(code);
    if (ids) ids.push(t.id);
    else groups.set(code, [t.id]);
  }
  return [...groups].filter(([, ids]) => ids.length > 1).map(([code, teacherIds]) => ({ code, teacherIds }));
}
