// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { findConflicts, isShared, paths, type DayIndex, type Entry, type EntryMove, type MoveEntriesRes } from '@sathiya/core';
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
  if (!Array.isArray(v) || v.length < 1 || v.length > 2) invalid('Move one lesson, or swap two');
  const place = (p: Record<string, unknown>) => ({ day: int(p.day, 'day', 0, 4) as DayIndex, period: int(p.period, 'period', 1, 30) });
  const moves = (v as unknown[]).map((x): EntryMove => {
    const m = obj(x, 'move');
    return { entryId: docId(m.entryId, 'entryId'), ...place(m), from: place(obj(m.from, 'from')) };
  });
  if (moves[0]!.entryId === moves[1]?.entryId) invalid('A swap needs two different lessons');
  return moves;
}

export const moveEntries = onCall(callOpts, async (req): Promise<MoveEntriesRes> => {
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
    if (before.some((e, i) => e.day !== moves[i]!.from.day || e.period !== moves[i]!.from.period)) fail('failed-precondition', 'stale', 'A lesson has been moved since; check again');
    if (before.length > 1 && before.some(isShared)) invalid('Group and combined lessons cannot be swapped');
    const after = before.map((e, i) => ({ ...e, day: moves[i]!.day, period: moves[i]!.period }));
    for (const e of after) validateDraft(ctx, e);

    const keys = new Set([...before, ...after].flatMap(lockKeys));
    const locks = [...keys].sort().map((k) => db.doc(slotLock(sid, yid, k)));
    await tx.getAll(...locks);

    const moving = new Set(after.map((e) => e.id));
    const rest = (await neighbours(tx, entries, after)).filter((e) => !moving.has(e.id));
    const conflicts = after.flatMap((e, i) => findConflicts(e, i === 0 ? [...rest, ...after.slice(1)] : rest, ctx));
    if (conflicts.length) fail('failed-precondition', 'clash', 'The move clashes with the timetable', { conflicts });

    for (const lock of locks) tx.set(lock, { updatedAt: FieldValue.serverTimestamp(), entryId: after[0]!.id });
    for (const e of after) tx.update(entries.doc(e.id), { day: e.day, period: e.period });
  });
  return { ok: true };
});
