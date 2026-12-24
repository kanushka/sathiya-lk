// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { formatStaffId, isValidStaffId } from './staff';
import type { Teacher } from './types';

type StaffRow = Pick<Teacher, 'id' | 'staffId'>;
export interface StaffIdMove { teacherId: string; from: string; to: string }

function numbered(teachers: readonly StaffRow[], prefix: string): { id: string; staffId: string; n: number }[] {
  return teachers
    .filter((t) => isValidStaffId(prefix, t.staffId))
    .map((t) => ({ id: t.id, staffId: t.staffId, n: Number(t.staffId.slice(prefix.length)) }))
    .filter((t) => t.n > 0)
    .sort((a, b) => a.n - b.n);
}

export function staffIdGaps(teachers: readonly StaffRow[], prefix: string): string[] {
  const used = new Set(numbered(teachers, prefix).map((t) => t.n));
  return Array.from({ length: Math.max(0, ...used) }, (_, i) => i + 1)
    .filter((n) => !used.has(n))
    .map((n) => formatStaffId(prefix, n));
}

export function closeStaffIdGaps(teachers: readonly StaffRow[], prefix: string): StaffIdMove[] {
  return numbered(teachers, prefix)
    .map((t, i) => ({ teacherId: t.id, from: t.staffId, to: formatStaffId(prefix, i + 1) }))
    .filter((m) => m.from !== m.to);
}

/** Closes only the gap the leaver makes. Null when the leaver's ID has an old prefix, which never moves. */
export function moveStaffIdsUpAfter(teachers: readonly StaffRow[], leaverId: string, prefix: string): StaffIdMove[] | null {
  const rows = numbered(teachers, prefix);
  const leaver = rows.find((t) => t.id === leaverId);
  if (!leaver) return null;
  return rows.filter((t) => t.n > leaver.n).map((t) => ({ teacherId: t.id, from: t.staffId, to: formatStaffId(prefix, t.n - 1) }));
}
