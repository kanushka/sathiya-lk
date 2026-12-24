// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { paths } from '@sathiya/core';
import type { Transaction } from 'firebase-admin/firestore';
import { db } from './admin';

// The latest year (highest label) is the draft being edited; older years keep their snapshots.
export async function latestYearId(sid: string, tx?: Transaction): Promise<string | undefined> {
  const ref = db.collection(paths.years(sid));
  const years = await (tx ? tx.get(ref) : ref.get());
  return years.docs
    .map((y) => ({ id: y.id, label: String(y.get('label') ?? '') }))
    .sort((a, b) => b.label.localeCompare(a.label, 'en', { numeric: true }))[0]?.id;
}
