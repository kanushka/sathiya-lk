// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { changeClassTemplate, classTemplateChangeIsBlocked, DAY_INDEXES, paths, periodsFor, type ClassTemplateSummary, type Entry, type PeriodTemplate, type SchoolClass, type SetClassTemplateRes } from '@sathiya/core';
import { onCall } from 'firebase-functions/v2/https';
import { db } from './lib/admin';
import { callOpts } from './lib/callOptions';
import { docId, docIdList, fail, invalid, obj, requireSchoolAdmin } from './lib/guards';
import { changeDraft } from './lib/draftTimetable';
import { loadEntries } from './lib/loadContext';
import { latestYearId } from './lib/yearEntries';

const MAX_CLASSES = 100;

// The lessons and times behind the summary, so a save after either changed is refused as stale.
function shown(summary: ClassTemplateSummary, entries: Entry[], classes: SchoolClass[], templates: PeriodTemplate[], templateId: string): unknown {
  const changing = classes.filter((c) => summary.classIds.includes(c.id));
  const used = new Set([templateId, ...changing.map((c) => c.templateId)]);
  return [
    changing.map((c) => [c.id, c.templateId]),
    templates.filter((t) => used.has(t.id)).map((t) => [t.id, DAY_INDEXES.map((d) => periodsFor(t, d).map((p) => [p.start, p.end]))]),
    entries.filter((e) => e.classIds.some((id) => summary.classIds.includes(id))).map((e) => [e.id, e.day, e.period, e.classIds, e.groupKey, e.lessons.map((l) => [l.subjectId, l.teacherId])]),
  ];
}

export const setClassTemplate = onCall(callOpts, async (req): Promise<SetClassTemplateRes> => {
  const data = obj(req.data, 'request');
  const { sid, school } = await requireSchoolAdmin(req, data.schoolId);
  const classIds = docIdList(data.classIds, 'classIds');
  if (classIds.length === 0 || classIds.length > MAX_CLASSES) invalid(`classIds must be a list of 1–${MAX_CLASSES}`);
  const templateId = docId(data.templateId, 'templateId');
  const dryRun = data.dryRun === true;
  if (!dryRun && typeof data.checked !== 'string') invalid('checked is required to save');

  const yid = await latestYearId(sid);
  const activeId = school.activeYearId;
  const older = activeId && activeId !== yid ? await Promise.all([db.doc(`${paths.years(sid)}/${activeId}`).get(), loadEntries(sid, activeId)]) : undefined;

  const { summary, checked } = await changeDraft({ sid, year: 'latest', dryRun, checked: data.checked }, ({ ctx, years: [latest] }) => {
    const { classes, templates } = ctx;
    if (!templates.some((t) => t.id === templateId)) invalid('Unknown template');
    for (const id of classIds) if (!classes.some((c) => c.id === id)) invalid(`Unknown class ${id}`);

    const entries = latest?.entries ?? [];
    const summary: ClassTemplateSummary = changeClassTemplate({ ctx, entries, classIds, templateId });
    if (older?.[0].get('status') === 'published' && older[1].some((e) => e.classIds.some((id) => summary.classIds.includes(id)))) {
      summary.olderPublished = String(older[0].get('label') ?? '');
    }
    if (summary.classIds.length > MAX_CLASSES) invalid(`${summary.classIds.length} classes share these lessons; the limit is ${MAX_CLASSES}`);
    return {
      summary,
      setup: { classes: summary.classIds.map((id) => ({ id, templateId })) },
      basis: shown(summary, entries, classes, templates, templateId),
      refuse: () => {
        if (summary.classIds.some((id) => !classIds.includes(id))) fail('failed-precondition', 'stale', 'These classes now share lessons with others; check again');
        if (classTemplateChangeIsBlocked(summary)) fail('failed-precondition', 'template-in-use', 'Lessons do not fit in the new template', { summary });
      },
    };
  });
  return { ...summary, checked };
});
