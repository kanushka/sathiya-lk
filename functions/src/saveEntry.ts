// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { paths, withTeacherIds, type SaveEntryRes } from '@sathiya/core';
import { onCall } from 'firebase-functions/v2/https';
import { db } from './lib/admin';
import { callOpts } from './lib/callOptions';
import { changeDraft } from './lib/draftTimetable';
import { parseDraft, validateDraft } from './lib/entryDraft';
import { docId, fail, invalid, obj, optDocId, requireSchoolAdmin } from './lib/guards';

export const saveEntry = onCall(callOpts, async (req): Promise<SaveEntryRes> => {
  const data = obj(req.data, 'request');
  const { sid } = await requireSchoolAdmin(req, data.schoolId);
  const yid = docId(data.yearId, 'yearId');
  const draft = parseDraft(data.entry);
  const replaced = optDocId(data.replacesEntryId, 'replacesEntryId');
  if (replaced !== undefined && replaced === draft.id) invalid('A lesson cannot replace itself');

  const existingIds = [draft.id, replaced].flatMap((id) => (id === undefined ? [] : [id]));
  const id = draft.id ?? db.collection(paths.entries(sid, yid)).doc().id;
  await changeDraft({ sid, year: { id: yid }, touching: { lessons: [draft], entryIds: existingIds } }, ({ ctx, years }) => {
    validateDraft(ctx, draft);
    if (existingIds.some((x) => !years[0]!.entries.some((e) => e.id === x))) fail('not-found', 'invalid', 'Entry not found');
    return { summary: null, years: [{ id: yid, save: [{ ...withTeacherIds(draft), id }], remove: replaced === undefined ? [] : [replaced] }] };
  });
  return { entryId: id };
});
