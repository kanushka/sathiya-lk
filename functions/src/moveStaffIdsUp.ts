// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { closeStaffIdGaps, type MoveStaffIdsUpRes } from '@sathiya/core';
import { onCall } from 'firebase-functions/v2/https';
import { callOpts } from './lib/callOptions';
import { assertChecked, fingerprint } from './lib/fingerprint';
import { invalid, obj, requireSchoolAdmin } from './lib/guards';
import { readStaffIdMoves, readTeachers } from './lib/staffIdMoves';
import { runTx } from './lib/tx';

export const moveStaffIdsUp = onCall(callOpts, async (req): Promise<MoveStaffIdsUpRes> => {
  const data = obj(req.data, 'request');
  const { sid, school } = await requireSchoolAdmin(req, data.schoolId);
  const dryRun = data.dryRun === true;
  if (!dryRun && typeof data.checked !== 'string') invalid('checked is required to save');

  return runTx(async (tx) => {
    const staffIds = closeStaffIdGaps(await readTeachers(tx, sid), school.staffPrefix);
    const checked = fingerprint(staffIds);
    if (!dryRun) {
      assertChecked(data.checked, checked);
      (await readStaffIdMoves(tx, sid, staffIds))();
    }
    return { staffIds, checked };
  });
});
