// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { changeClassTeachers, type ClassTeacherChange, type SetClassTeachersRes } from '@sathiya/core';
import { onCall } from 'firebase-functions/v2/https';
import { callOpts } from './lib/callOptions';
import { changeDraft } from './lib/draftTimetable';
import { docId, fail, invalid, obj, requireSchoolAdmin } from './lib/guards';

// A swap changes two classes. The cap keeps the entry writes well inside one transaction.
const MAX_CHANGES = 4;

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

  const { summary, checked } = await changeDraft({ sid, year: 'latest', dryRun, checked: data.checked }, ({ ctx, years: [latest] }) => {
    const { classes, teachers } = ctx;
    const changed = new Set(changes.map((c) => c.classId));
    for (const { classId, from, to } of changes) {
      if (to !== null && !teachers.some((t) => t.id === to)) invalid(`Unknown teacher ${to}`);
      const cls = classes.find((c) => c.id === classId) ?? invalid(`Unknown class ${classId}`);
      const taken = to !== null && classes.some((c) => !changed.has(c.id) && c.classTeacherId === to);
      if ((cls.classTeacherId ?? null) !== from || taken) fail('failed-precondition', 'stale', 'The class teachers have changed; reload');
    }
    const { entries, summary } = changeClassTeachers({ ctx, entries: latest?.entries ?? [], changes });
    return {
      summary,
      years: latest ? [{ id: latest.year.id, save: entries }] : [],
      setup: { classes: changes.map(({ classId, to }) => ({ id: classId, classTeacherId: to })) },
    };
  });
  return { ...summary, checked };
});
