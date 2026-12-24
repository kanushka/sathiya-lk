// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { handOverClasses, handOverLessons, moveStaffIdsUpAfter, type TransferTeacherRes } from '@sathiya/core';
import { logger } from 'firebase-functions/logger';
import { onCall } from 'firebase-functions/v2/https';
import { callOpts } from './lib/callOptions';
import { syncClaimsAndRevoke } from './lib/claims';
import { changeDraft } from './lib/draftTimetable';
import { bool, docId, fail, invalid, obj, requireSchoolAdmin } from './lib/guards';
import { readStaffIdMoves } from './lib/staffIdMoves';
import { readTeacherRemoval, revokeTeacherSessions } from './lib/teacherRemoval';

export const transferTeacher = onCall(callOpts, async (req): Promise<TransferTeacherRes> => {
  const data = obj(req.data, 'request');
  const { sid } = await requireSchoolAdmin(req, data.schoolId);
  const from = docId(data.teacherId, 'teacherId');
  const to = data.toTeacherId === null ? null : docId(data.toTeacherId, 'toTeacherId');
  if (to === from) invalid('The lessons must go to another teacher');
  const moveIds = bool(data.moveIds, 'moveIds');
  const dryRun = data.dryRun === true;
  if (!dryRun && typeof data.checked !== 'string') invalid('checked is required to save');

  let accounts: string[] = [];
  const { summary, checked } = await changeDraft({ sid, year: 'open', dryRun, checked: data.checked }, ({ ctx, years: open }) => {
    const { school, teachers, classes } = ctx;
    if (!teachers.some((t) => t.id === from)) fail('not-found', 'invalid', 'Unknown teacher');
    if (to !== null && !teachers.some((t) => t.id === to)) fail('failed-precondition', 'stale', 'The chosen teacher was removed');

    const years = open.map(({ year, entries }) => ({ year, ...handOverLessons({ ctx, entries, from, to }) }));
    const result = {
      years: years.map((y) => ({ yearId: y.year.id, label: y.year.label ?? '', ...y.summary })),
      classes: handOverClasses(classes, from, to),
      staffIds: moveStaffIdsUpAfter(teachers, from, school.staffPrefix),
    };
    return {
      summary: result,
      years: years.map((y) => ({ id: y.year.id, save: y.entries })),
      setup: { classes: result.classes.map((c) => ({ id: c.classId, classTeacherId: c.teacherId })) },
      basis: [from, to],
      onSave: async (tx) => {
        const removeTeacher = await readTeacherRemoval(tx, sid, from);
        const moveStaffIds = await readStaffIdMoves(tx, sid, (moveIds && result.staffIds) || []);
        // After every check, so a refusal here signs nobody out. If the commit then fails, or its retry is refused, the leaver only has to sign in again.
        await revokeTeacherSessions(sid, from);
        return () => {
          moveStaffIds();
          accounts = removeTeacher();
        };
      },
    };
  });

  try {
    await syncClaimsAndRevoke(accounts);
  } catch (e) {
    // The transfer is saved. The accounts were signed out before it, and signing in again repairs their claims.
    logger.error('Could not finish account cleanup after a teacher transfer', { sid, teacherId: from, error: String(e) });
  }
  return { ...summary, checked };
});
