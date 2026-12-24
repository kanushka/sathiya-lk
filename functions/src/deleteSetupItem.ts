// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { setupUses, totalUses, type DeleteSetupItemReq, type DeleteSetupItemRes } from '@sathiya/core';
import { onCall } from 'firebase-functions/v2/https';
import { callOpts } from './lib/callOptions';
import { syncClaimsAndRevoke } from './lib/claims';
import { changeDraft, type Draft, type DraftChange } from './lib/draftTimetable';
import { docId, fail, invalid, obj, requireSchoolAdmin } from './lib/guards';
import { readTeacherRemoval, revokeTeacherSessions } from './lib/teacherRemoval';

type Kind = DeleteSetupItemReq['kind'];
const LISTS = { teacher: 'teachers', subject: 'subjects', class: 'classes', template: 'templates', grade: 'grades' } as const;

const deleted = { deleted: true, usedIn: 0 };

// A grade goes with its classes, so any year's entries for those classes block it.
function deleteGrade(id: string, { ctx, years }: Draft): DraftChange<DeleteSetupItemRes> {
  const classIds = ctx.classes.filter((c) => c.gradeId === id).map((c) => c.id);
  const usedIn = years.reduce((n, y) => n + y.entries.filter((e) => e.classIds.some((c) => classIds.includes(c))).length, 0);
  if (usedIn > 0) return { summary: { deleted: false, usedIn, uses: { slots: usedIn } } };
  return { summary: deleted, setup: { remove: [{ kind: 'grade', id }, ...classIds.map((c) => ({ kind: 'class' as const, id: c }))] } };
}

export const deleteSetupItem = onCall(callOpts, async (req): Promise<DeleteSetupItemRes> => {
  const data = obj(req.data, 'request');
  const { sid } = await requireSchoolAdmin(req, data.schoolId);
  const kind = data.kind as Kind;
  if (typeof kind !== 'string' || !Object.hasOwn(LISTS, kind)) invalid('kind must be teacher, subject, class, template or grade');
  const id = docId(data.id, 'id');

  let accounts: string[] = [];
  const { summary } = await changeDraft({ sid, year: kind === 'grade' ? 'all' : 'latest' }, (draft): DraftChange<DeleteSetupItemRes> => {
    if (!draft.ctx[LISTS[kind]].some((x) => x.id === id)) fail('not-found', 'invalid', `Unknown ${kind}`);
    if (kind === 'grade') return deleteGrade(id, draft);
    const uses = setupUses(kind, id, draft.ctx, draft.years[0]?.entries ?? []);
    const usedIn = totalUses(uses);
    if (usedIn > 0) return { summary: { deleted: false, usedIn, uses } };
    if (kind !== 'teacher') return { summary: deleted, setup: { remove: [{ kind, id }] } };
    return {
      summary: deleted,
      onSave: async (tx) => {
        const removeTeacher = await readTeacherRemoval(tx, sid, id);
        await revokeTeacherSessions(sid, id);
        return () => void (accounts = removeTeacher());
      },
    };
  });
  if (accounts.length > 0) await syncClaimsAndRevoke(accounts);
  return summary;
});
