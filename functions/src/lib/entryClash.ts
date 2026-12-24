// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { Entry } from '@sathiya/core';
import type { CollectionReference, Transaction } from 'firebase-admin/firestore';

type Placed = Pick<Entry, 'day' | 'classIds' | 'teacherIds'>;

// Firestore caps array-contains-any at 30 values.
const chunks = <T>(xs: T[], n = 30): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export const lockKeys = (e: Placed): string[] => [
  ...e.teacherIds.map((t) => `${e.day}_t_${t}`),
  ...e.classIds.map((c) => `${e.day}_c_${c}`),
];

/** Every stored entry that shares a day and a teacher or class with one of `placed`. */
export async function neighbours(tx: Transaction, entries: CollectionReference, placed: Placed[]): Promise<Entry[]> {
  const found = new Map<string, Entry>();
  for (const p of placed) {
    const sameDay = entries.where('day', '==', p.day);
    const queries = [
      ...chunks(p.teacherIds).map((ids) => sameDay.where('teacherIds', 'array-contains-any', ids)),
      ...chunks(p.classIds).map((ids) => sameDay.where('classIds', 'array-contains-any', ids)),
    ];
    for (const q of queries) for (const d of (await tx.get(q)).docs) found.set(d.id, { ...(d.data() as Entry), id: d.id });
  }
  return [...found.values()];
}
