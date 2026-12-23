// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { changeClassTeachers, paths, type ClassTeacherChange, type Entry, type SchoolClass, type SetClassTeachersRes } from '@sathiya/core';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { db } from './lib/admin';
import { callOpts } from './lib/callOptions';
import { docId, fail, invalid, obj, requireSchoolAdmin } from './lib/guards';
import { loadContext } from './lib/loadContext';
import { slotLock } from './lib/slotLocks';
import { runTx } from './lib/tx';
import { assertNotApplying } from './lib/yearBusy';
import { latestYearId } from './lib/yearEntries';

// A swap changes two classes. The cap keeps the entry writes well inside one transaction.
const MAX_CHANGES = 4;
const DAYS = [0, 1, 2, 3, 4];

const teacherOrNull = (v: unknown, name: string): string | null => (v === null ? null : docId(v, name));

function parseChanges(v: unknown): ClassTeacherChange[] {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_CHANGES) invalid(`changes must be a list of 1–${MAX_CHANGES}`);
  const changes = (v as unknown[]).map((raw): ClassTeacherChange => {
    const c = obj(raw, 'change');
    return { classId: docId(c.classId, 'classId'), from: teacherOrNull(c.from, 'from'), to: teacherOrNull(c.to, 'to') };
  });
  if (new Set(changes.map((c) => c.classId)).size !== changes.length) invalid('A class can be changed only once');
  const incoming = changes.flatMap((c) => (c.to === null ? [] : [c.to]));
  if (new Set(incoming).size !== incoming.length) invalid('A teacher can own only one class');
  return changes;
}

export const setClassTeachers = onCall(callOpts, async (req): Promise<SetClassTeachersRes> => {
  const data = obj(req.data, 'request');
  const { sid } = await requireSchoolAdmin(req, data.schoolId);
  const changes = parseChanges(data.changes);
  const dryRun = data.dryRun === true;

  const [setup, yid] = await Promise.all([loadContext(sid), latestYearId(sid)]);
  for (const { to } of changes) if (to !== null && !setup.teachers.some((t) => t.id === to)) invalid(`Unknown teacher ${to}`);

  return runTx(async (tx) => {
    const [classSnap, year, entrySnap] = await Promise.all([
      tx.get(db.collection(paths.classes(sid))),
      yid ? tx.get(db.doc(`${paths.years(sid)}/${yid}`)) : undefined,
      yid ? tx.get(db.collection(paths.entries(sid, yid))) : undefined,
    ]);
    const classes = classSnap.docs.map((d) => ({ ...(d.data() as Omit<SchoolClass, 'id'>), id: d.id }));
    const changed = new Set(changes.map((c) => c.classId));
    for (const { classId, from, to } of changes) {
      const cls = classes.find((c) => c.id === classId) ?? invalid(`Unknown class ${classId}`);
      const taken = to !== null && classes.some((c) => !changed.has(c.id) && c.classTeacherId === to);
      if ((cls.classTeacherId ?? null) !== from || taken) fail('failed-precondition', 'stale', 'The class teachers have changed; reload');
    }

    const entries = entrySnap ? entrySnap.docs.map((d) => ({ ...(d.data() as Omit<Entry, 'id'>), id: d.id })) : [];
    const { entries: updates, summary } = changeClassTeachers({ ctx: { ...setup, classes }, entries, changes });
    if (dryRun) return summary;
    if (year) assertNotApplying(year);

    for (const { classId, to } of changes) tx.update(db.doc(`${paths.classes(sid)}/${classId}`), { classTeacherId: to ?? FieldValue.delete() });
    for (const e of updates) tx.update(db.doc(`${paths.entries(sid, yid!)}/${e.id}`), { lessons: e.lessons, teacherIds: e.teacherIds });
    if (updates.length > 0) {
      // The same lock docs saveEntry takes, so a lesson saved at the same moment cannot double-book a teacher.
      const keys = new Set(changes.flatMap((c) => [`c_${c.classId}`, ...[c.from, c.to].flatMap((t) => (t === null ? [] : [`t_${t}`]))]));
      for (const key of keys) for (const day of DAYS) tx.set(db.doc(slotLock(sid, yid!, `${day}_${key}`)), { updatedAt: FieldValue.serverTimestamp() });
    }
    return summary;
  });
});
