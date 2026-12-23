// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { changeClassTemplate, classTemplateChangeIsBlocked, DAY_INDEXES, paths, periodsFor, type ClassTemplateSummary, type Entry, type PeriodTemplate, type SchoolClass, type SetClassTemplateRes } from '@sathiya/core';
import { createHash } from 'node:crypto';
import { onCall } from 'firebase-functions/v2/https';
import { db } from './lib/admin';
import { callOpts } from './lib/callOptions';
import { docId, docIdList, fail, invalid, obj, requireSchoolAdmin } from './lib/guards';
import { loadContext, loadEntries } from './lib/loadContext';
import { runTx } from './lib/tx';
import { assertNotApplying } from './lib/yearBusy';
import { latestYearId } from './lib/yearEntries';

const MAX_CLASSES = 100;

function fingerprint(summary: ClassTemplateSummary, entries: Entry[], classes: SchoolClass[], templates: PeriodTemplate[], templateId: string): string {
  const changing = classes.filter((c) => summary.classIds.includes(c.id));
  const used = new Set([templateId, ...changing.map((c) => c.templateId)]);
  const state = [
    summary,
    changing.map((c) => [c.id, c.templateId]),
    templates.filter((t) => used.has(t.id)).map((t) => [t.id, DAY_INDEXES.map((d) => periodsFor(t, d).map((p) => [p.start, p.end]))]),
    entries.filter((e) => e.classIds.some((id) => summary.classIds.includes(id))).map((e) => [e.id, e.day, e.period, e.classIds, e.groupKey, e.lessons.map((l) => [l.subjectId, l.teacherId])]),
  ];
  return createHash('sha256').update(JSON.stringify(state)).digest('hex');
}

export const setClassTemplate = onCall(callOpts, async (req): Promise<SetClassTemplateRes> => {
  const data = obj(req.data, 'request');
  const { sid, school } = await requireSchoolAdmin(req, data.schoolId);
  const classIds = docIdList(data.classIds, 'classIds');
  if (classIds.length === 0 || classIds.length > MAX_CLASSES) invalid(`classIds must be a list of 1–${MAX_CLASSES}`);
  const templateId = docId(data.templateId, 'templateId');
  const dryRun = data.dryRun === true;
  if (!dryRun && typeof data.checked !== 'string') invalid('checked is required to save');

  const [setup, yid] = await Promise.all([loadContext(sid), latestYearId(sid)]);
  const activeId = school.activeYearId;
  const older = activeId && activeId !== yid ? await Promise.all([db.doc(`${paths.years(sid)}/${activeId}`).get(), loadEntries(sid, activeId)]) : undefined;

  return runTx(async (tx) => {
    const [classSnap, templateSnap, year, entrySnap] = await Promise.all([
      tx.get(db.collection(paths.classes(sid))),
      tx.get(db.collection(paths.templates(sid))),
      yid ? tx.get(db.doc(`${paths.years(sid)}/${yid}`)) : undefined,
      yid ? tx.get(db.collection(paths.entries(sid, yid))) : undefined,
    ]);
    const classes = classSnap.docs.map((d) => ({ ...(d.data() as Omit<SchoolClass, 'id'>), id: d.id }));
    const templates = templateSnap.docs.map((d) => ({ ...(d.data() as Omit<PeriodTemplate, 'id'>), id: d.id }));
    if (!templates.some((t) => t.id === templateId)) invalid('Unknown template');
    for (const id of classIds) if (!classes.some((c) => c.id === id)) invalid(`Unknown class ${id}`);

    const entries = entrySnap ? entrySnap.docs.map((d) => ({ ...(d.data() as Omit<Entry, 'id'>), id: d.id })) : [];
    const summary: ClassTemplateSummary = changeClassTemplate({ ctx: { ...setup, classes, templates }, entries, classIds, templateId });
    if (older?.[0].get('status') === 'published' && older[1].some((e) => e.classIds.some((id) => summary.classIds.includes(id)))) {
      summary.olderPublished = String(older[0].get('label') ?? '');
    }
    if (summary.classIds.length > MAX_CLASSES) invalid(`${summary.classIds.length} classes share these lessons; the limit is ${MAX_CLASSES}`);
    const checked = fingerprint(summary, entries, classes, templates, templateId);
    if (dryRun) return { ...summary, checked };

    if (year) assertNotApplying(year);
    if (summary.classIds.some((id) => !classIds.includes(id))) fail('failed-precondition', 'stale', 'These classes now share lessons with others; check again');
    if (classTemplateChangeIsBlocked(summary)) fail('failed-precondition', 'template-in-use', 'Lessons do not fit in the new template', { summary });
    if (data.checked !== checked) fail('failed-precondition', 'stale', 'The timetable changed since it was checked; check again');
    for (const id of summary.classIds) tx.update(db.doc(`${paths.classes(sid)}/${id}`), { templateId });
    return { ...summary, checked };
  });
});
