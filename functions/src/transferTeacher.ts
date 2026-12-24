// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { handOverClasses, handOverLessons, moveStaffIdsUpAfter, normalizeTeacher, paths, type Entry, type SchoolClass, type TransferTeacherRes } from '@sathiya/core';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { db } from './lib/admin';
import { callOpts } from './lib/callOptions';
import { syncClaimsAndRevoke } from './lib/claims';
import { assertChecked, fingerprint } from './lib/fingerprint';
import { bool, docId, fail, invalid, obj, requireSchoolAdmin } from './lib/guards';
import { loadContext } from './lib/loadContext';
import { slotLock } from './lib/slotLocks';
import { readStaffIdMoves, readTeachers } from './lib/staffIdMoves';
import { readTeacherRemoval, revokeTeacherSessions } from './lib/teacherRemoval';
import { runTx } from './lib/tx';
import { assertNotApplying } from './lib/yearBusy';
import { latestYearId } from './lib/yearEntries';

const DAYS = [0, 1, 2, 3, 4];

export const transferTeacher = onCall(callOpts, async (req): Promise<TransferTeacherRes> => {
  const data = obj(req.data, 'request');
  const { sid, school } = await requireSchoolAdmin(req, data.schoolId);
  const from = docId(data.teacherId, 'teacherId');
  const to = data.toTeacherId === null ? null : docId(data.toTeacherId, 'toTeacherId');
  if (to === from) invalid('The lessons must go to another teacher');
  const moveIds = bool(data.moveIds, 'moveIds');
  const dryRun = data.dryRun === true;
  if (!dryRun && typeof data.checked !== 'string') invalid('checked is required to save');

  const [setup, latest] = await Promise.all([loadContext(sid), latestYearId(sid)]);
  const yearIds = [...new Set([latest, school.activeYearId].flatMap((id) => (id ? [id] : [])))];

  const run = (save: boolean) =>
    runTx(async (tx) => {
      const [teachers, classSnap, ...yearSnaps] = await Promise.all([
        readTeachers(tx, sid),
        tx.get(db.collection(paths.classes(sid))),
        ...yearIds.map(async (yid) => {
          const [doc, entries] = await Promise.all([tx.get(db.doc(`${paths.years(sid)}/${yid}`)), tx.get(db.collection(paths.entries(sid, yid)))]);
          return { yid, doc, entries: entries.docs.map((d) => ({ ...(d.data() as Omit<Entry, 'id'>), id: d.id })) };
        }),
      ]);
      if (!teachers.some((t) => t.id === from)) fail('not-found', 'invalid', 'Unknown teacher');
      if (to !== null && !teachers.some((t) => t.id === to)) fail('failed-precondition', 'stale', 'The chosen teacher was removed');
      const classes = classSnap.docs.map((d) => ({ ...(d.data() as Omit<SchoolClass, 'id'>), id: d.id }));
      const ctx = { ...setup, teachers: teachers.map(normalizeTeacher), classes };

      // Older years keep their lessons as they were.
      const open = yearSnaps.filter((y) => y.doc.exists && (y.yid === latest || y.doc.get('status') === 'published'));
      const years = open.map((y) => ({ ...y, ...handOverLessons({ ctx, entries: y.entries, from, to }) }));
      const result = {
        years: years.map((y) => ({ yearId: y.yid, label: String(y.doc.get('label') ?? ''), ...y.summary })),
        classes: handOverClasses(classes, from, to),
        staffIds: moveStaffIdsUpAfter(teachers, from, school.staffPrefix),
      };
      const own = years.map((y) => y.entries.map((e) => [e.id, e.day, e.period, e.classIds, e.lessons.map((l) => [l.subjectId, l.teacherId])]));
      const checked = fingerprint([from, to, result, own]);
      const res: TransferTeacherRes = { ...result, checked };
      if (dryRun) return { res, accounts: [] };

      for (const y of years) assertNotApplying(y.doc);
      assertChecked(data.checked, checked);
      if (!save) return { res, accounts: [] };

      const removeTeacher = await readTeacherRemoval(tx, sid, from);
      const moveStaffIds = await readStaffIdMoves(tx, sid, (moveIds && result.staffIds) || []);
      for (const c of result.classes) tx.update(db.doc(`${paths.classes(sid)}/${c.classId}`), { classTeacherId: c.teacherId ?? FieldValue.delete() });
      for (const y of years) {
        for (const e of y.entries) tx.update(db.doc(`${paths.entries(sid, y.yid)}/${e.id}`), { lessons: e.lessons, teacherIds: e.teacherIds });
        // The same lock docs saveEntry takes, so a lesson saved at the same moment cannot double-book a teacher.
        const keys = new Set([`t_${from}`, ...(to === null ? [] : [`t_${to}`]), ...y.entries.flatMap((e) => e.classIds.map((c) => `c_${c}`))]);
        for (const key of keys) for (const day of DAYS) tx.set(db.doc(slotLock(sid, y.yid, `${day}_${key}`)), { updatedAt: FieldValue.serverTimestamp() });
      }
      moveStaffIds();
      return { res, accounts: removeTeacher() };
    });

  const first = await run(false);
  if (dryRun) return first.res;
  // Checked once before revoking, so a refused transfer signs nobody out.
  await revokeTeacherSessions(sid, from);
  const { res, accounts } = await run(true);
  await syncClaimsAndRevoke(accounts);
  return res;
});
