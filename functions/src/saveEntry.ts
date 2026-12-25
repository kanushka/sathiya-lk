// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { findConflicts, paths, withTeacherIds, type Entry, type SaveEntryRes } from '@sathiya/core';
import { FieldValue, type DocumentReference } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { db } from './lib/admin';
import { callOpts } from './lib/callOptions';
import { docId, fail, invalid, obj, requireSchoolAdmin } from './lib/guards';
import { lockKeys, neighbours } from './lib/entryClash';
import { parseDraft, validateDraft } from './lib/entryDraft';
import { loadContext } from './lib/loadContext';
import { slotLock } from './lib/slotLocks';
import { runTx } from './lib/tx';
import { assertNotApplying } from './lib/yearBusy';

export const saveEntry = onCall(callOpts, async (req): Promise<SaveEntryRes> => {
  const data = obj(req.data, 'request');
  const { sid } = await requireSchoolAdmin(req, data.schoolId);
  const yid = docId(data.yearId, 'yearId');
  const draft = withTeacherIds(parseDraft(data.entry));

  const yearRef = db.doc(`${paths.years(sid)}/${yid}`);
  const entries = db.collection(paths.entries(sid, yid));
  const ref = draft.id !== undefined ? entries.doc(draft.id) : entries.doc();

  await runTx(async (tx) => {
    const ctx = await loadContext(sid, tx);
    validateDraft(ctx, draft);
    const year = await tx.get(yearRef);
    if (!year.exists) invalid('Unknown year');
    assertNotApplying(year);
    const keys = new Set(lockKeys(draft));
    if (draft.id !== undefined) {
      const old = await tx.get(ref);
      if (!old.exists) fail('not-found', 'invalid', 'Entry not found');
      lockKeys(old.data() as Entry).forEach((k) => keys.add(k));
    }
    // Every clash shares a (day, teacher) or (day, class) with the draft, so these lock docs serialise competing saves.
    const locks: DocumentReference[] = [...keys].sort().map((k) => db.doc(slotLock(sid, yid, k)));
    await tx.getAll(...locks);

    const found = await neighbours(tx, entries, [draft]);
    const conflicts = findConflicts(draft, found, ctx);
    if (conflicts.length) fail('failed-precondition', 'clash', 'The entry clashes with the timetable', { conflicts });

    for (const lock of locks) tx.set(lock, { updatedAt: FieldValue.serverTimestamp(), entryId: ref.id });
    const { id: _id, ...doc } = draft;
    tx.set(ref, doc);
  });
  return { entryId: ref.id };
});
