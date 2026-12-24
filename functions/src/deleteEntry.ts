// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { DeleteEntryRes } from '@sathiya/core';
import { onCall } from 'firebase-functions/v2/https';
import { callOpts } from './lib/callOptions';
import { changeDraft } from './lib/draftTimetable';
import { docId, fail, obj, requireSchoolAdmin } from './lib/guards';

export const deleteEntry = onCall(callOpts, async (req): Promise<DeleteEntryRes> => {
  const data = obj(req.data, 'request');
  const { sid } = await requireSchoolAdmin(req, data.schoolId);
  const yid = docId(data.yearId, 'yearId');
  const id = docId(data.entryId, 'entryId');
  await changeDraft({ sid, year: { id: yid }, touching: { lessons: [], entryIds: [id] } }, ({ years }) => {
    if (years[0]!.entries.length === 0) fail('not-found', 'invalid', 'Entry not found');
    return { summary: null, years: [{ id: yid, remove: [id] }] };
  });
  return { ok: true };
});
