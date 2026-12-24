// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { paths, setupUses, totalUses, type DeleteSetupItemReq, type DeleteSetupItemRes } from '@sathiya/core';
import { onCall } from 'firebase-functions/v2/https';
import { db } from './lib/admin';
import { callOpts } from './lib/callOptions';
import { syncClaimsAndRevoke } from './lib/claims';
import { docId, fail, invalid, obj, requireSchoolAdmin } from './lib/guards';
import { loadContext } from './lib/loadContext';
import { readTeacherRemoval, revokeTeacherSessions } from './lib/teacherRemoval';
import { runTx } from './lib/tx';
import { latestYearEntries } from './lib/yearEntries';

type Kind = DeleteSetupItemReq['kind'];
const KINDS: Record<Kind, (sid: string) => string> = { teacher: paths.teachers, subject: paths.subjects, class: paths.classes, template: paths.templates, grade: paths.grades };

const IN_LIMIT = 30;

// A grade goes with its classes, so any year's entries for those classes block it.
async function deleteGrade(sid: string, id: string): Promise<DeleteSetupItemRes> {
  return db.runTransaction(async (tx) => {
    const gradeRef = db.doc(`${paths.grades(sid)}/${id}`);
    const [grade, classes, years] = await Promise.all([
      tx.get(gradeRef),
      tx.get(db.collection(paths.classes(sid)).where('gradeId', '==', id)),
      tx.get(db.collection(paths.years(sid))),
    ]);
    if (!grade.exists) fail('not-found', 'invalid', 'Unknown grade');
    const classIds = classes.docs.map((c) => c.id);
    const chunks: string[][] = [];
    for (let i = 0; i < classIds.length; i += IN_LIMIT) chunks.push(classIds.slice(i, i + IN_LIMIT));
    const snaps = await Promise.all(
      years.docs.flatMap((y) => chunks.map((ids) => tx.get(db.collection(paths.entries(sid, y.id)).where('classIds', 'array-contains-any', ids)))),
    );
    const usedIn = new Set(snaps.flatMap((s) => s.docs.map((d) => d.ref.path))).size;
    if (usedIn > 0) return { deleted: false, usedIn, uses: { slots: usedIn } };
    tx.delete(gradeRef);
    for (const c of classes.docs) tx.delete(c.ref);
    return { deleted: true, usedIn: 0 };
  });
}

export const deleteSetupItem = onCall(callOpts, async (req): Promise<DeleteSetupItemRes> => {
  const data = obj(req.data, 'request');
  const { sid } = await requireSchoolAdmin(req, data.schoolId);
  const kind = data.kind as Kind;
  if (typeof kind !== 'string' || !Object.hasOwn(KINDS, kind)) invalid('kind must be teacher, subject, class, template or grade');
  const id = docId(data.id, 'id');
  if (kind === 'grade') return deleteGrade(sid, id);
  const ref = db.doc(`${KINDS[kind](sid)}/${id}`);
  const snap = await ref.get();
  if (!snap.exists) fail('not-found', 'invalid', `Unknown ${kind}`);

  const [ctx, entries] = await Promise.all([loadContext(sid), kind === 'template' ? Promise.resolve([]) : latestYearEntries(sid)]);
  const uses = setupUses(kind, id, ctx, entries);
  const usedIn = totalUses(uses);
  if (usedIn > 0) return { deleted: false, usedIn, uses };

  if (kind !== 'teacher') {
    await ref.delete();
    return { deleted: true, usedIn: 0 };
  }

  await revokeTeacherSessions(sid, id);
  const affected = await runTx(async (tx) => (await readTeacherRemoval(tx, sid, id))());
  await syncClaimsAndRevoke(affected);
  return { deleted: true, usedIn: 0 };
});
