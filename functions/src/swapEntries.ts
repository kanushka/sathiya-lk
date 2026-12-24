// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { findConflicts, paths, type DayIndex, type Entry, type EntryMove, type SwapEntriesRes } from '@sathiya/core';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { db } from './lib/admin';
import { callOpts } from './lib/callOptions';
import { lockKeys, neighbours } from './lib/entryClash';
import { validateDraft } from './lib/entryDraft';
import { docId, fail, int, invalid, obj, requireSchoolAdmin } from './lib/guards';
import { loadContext } from './lib/loadContext';
import { slotLock } from './lib/slotLocks';
import { runTx } from './lib/tx';
import { assertNotApplying } from './lib/yearBusy';

function parseMoves(v: unknown): EntryMove[] {
  if (!Array.isArray(v) || v.length !== 2) invalid('A swap needs two lessons');
  const moves = (v as unknown[]).map((x): EntryMove => {
    const m = obj(x, 'move');
    return { entryId: docId(m.entryId, 'entryId'), day: int(m.day, 'day', 0, 4) as DayIndex, period: int(m.period, 'period', 1, 30) };
  });
  if (moves[0]!.entryId === moves[1]!.entryId) invalid('A swap needs two different lessons');
  return moves;
}

export const swapEntries = onCall(callOpts, async (req): Promise<SwapEntriesRes> => {
  const data = obj(req.data, 'request');
  const { sid } = await requireSchoolAdmin(req, data.schoolId);
  const yid = docId(data.yearId, 'yearId');
  const moves = parseMoves(data.moves);

  const ctx = await loadContext(sid);
  const yearRef = db.doc(`${paths.years(sid)}/${yid}`);
  const entries = db.collection(paths.entries(sid, yid));

  await runTx(async (tx) => {
    const year = await tx.get(yearRef);
    if (!year.exists) invalid('Unknown year');
    assertNotApplying(year);

    const stored = await tx.getAll(...moves.map((m) => entries.doc(m.entryId)));
    if (stored.some((d) => !d.exists)) fail('not-found', 'invalid', 'Entry not found');
    const before = stored.map((d) => ({ ...(d.data() as Entry), id: d.id }));
    const after = before.map((e, i) => ({ ...e, day: moves[i]!.day, period: moves[i]!.period }));
    for (const e of after) validateDraft(ctx, e);

    const keys = new Set([...before, ...after].flatMap(lockKeys));
    const locks = [...keys].sort().map((k) => db.doc(slotLock(sid, yid, k)));
    await tx.getAll(...locks);

    const swapped = new Set(after.map((e) => e.id));
    const rest = (await neighbours(tx, entries, after)).filter((e) => !swapped.has(e.id));
    const conflicts = after.flatMap((e, i) => findConflicts(e, i === 0 ? [...rest, after[1]!] : rest, ctx));
    if (conflicts.length) fail('failed-precondition', 'clash', 'The swap clashes with the timetable', { conflicts });

    for (const lock of locks) tx.set(lock, { updatedAt: FieldValue.serverTimestamp(), entryId: after[0]!.id });
    for (const e of after) tx.update(entries.doc(e.id), { day: e.day, period: e.period });
  });
  return { ok: true };
});
