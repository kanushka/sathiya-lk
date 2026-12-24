// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { DAY_INDEXES, remapEntries, validateTemplate, type DayIndex, type PeriodTemplate, type SaveTemplateRes, type TemplatePatch, type TemplateRow } from '@sathiya/core';
import { onCall } from 'firebase-functions/v2/https';
import { callOpts } from './lib/callOptions';
import { changeDraft } from './lib/draftTimetable';
import { docId, fail, invalid, obj, optDocId, optStr, requireSchoolAdmin, str } from './lib/guards';

const MAX_ROWS = 40;
const MAX_TIME_LEN = 5;
const ROW_TYPES: readonly string[] = ['period', 'interval', 'activity'];

function parseRows(v: unknown, name: string): TemplateRow[] {
  if (!Array.isArray(v) || v.length > MAX_ROWS) invalid(`${name} must be a list of up to ${MAX_ROWS} rows`);
  return (v as unknown[]).map((raw) => {
    const r = obj(raw, 'row');
    if (typeof r.type !== 'string' || !ROW_TYPES.includes(r.type)) invalid('row type must be period, interval or activity');
    if (typeof r.start !== 'string' || typeof r.end !== 'string' || r.start.length > MAX_TIME_LEN || r.end.length > MAX_TIME_LEN) invalid('row start and end are required');
    const row: TemplateRow = { type: r.type as TemplateRow['type'], start: r.start as string, end: r.end as string };
    if (row.type === 'activity') {
      const nameEn = optStr(r.nameEn, 'nameEn');
      const nameSi = optStr(r.nameSi, 'nameSi');
      const subjectId = optDocId(r.subjectId, 'subjectId');
      if (nameEn !== undefined) row.nameEn = nameEn;
      if (nameSi !== undefined) row.nameSi = nameSi;
      if (subjectId !== undefined) row.subjectId = subjectId;
    }
    return row;
  });
}

function parsePatch(v: unknown): TemplatePatch {
  const p = obj(v, 'patch');
  if (p.mode !== 'same' && p.mode !== 'perDay') invalid('mode must be same or perDay');
  const patch: TemplatePatch = { name: str(p.name, 'name'), mode: p.mode as TemplatePatch['mode'], rows: [] };
  if (patch.mode === 'perDay') {
    const days = obj(p.days, 'days');
    patch.days = Object.fromEntries(DAY_INDEXES.map((d) => [d, parseRows(days[d], `days.${d}`)])) as Record<DayIndex, TemplateRow[]>;
    patch.rows = patch.days[DAY_INDEXES[0]!];
  } else {
    patch.rows = parseRows(p.rows, 'rows');
  }
  if (validateTemplate(patch).length > 0) invalid('Template rows are not valid');
  return patch;
}

export const saveTemplate = onCall(callOpts, async (req): Promise<SaveTemplateRes> => {
  const data = obj(req.data, 'request');
  const { sid } = await requireSchoolAdmin(req, data.schoolId);
  const templateId = docId(data.templateId, 'templateId');
  const patch = parsePatch(data.patch);
  const dryRun = data.dryRun === true;


  const subjectIds = new Set([...patch.rows, ...Object.values(patch.days ?? {}).flat()].flatMap((r) => (r.subjectId ? [r.subjectId] : [])));

  const res = await changeDraft({ sid, year: 'latest', dryRun, checked: data.checked }, ({ ctx, years: [latest] }) => {
    if ([...subjectIds].some((id) => !ctx.subjects.some((s) => s.id === id))) invalid('Unknown subject on an activity row');
    const before = ctx.templates.find((t) => t.id === templateId) ?? fail('not-found', 'invalid', 'Unknown template');
    const after: PeriodTemplate = { ...before, name: patch.name, mode: patch.mode, rows: patch.rows };
    delete after.days;
    if (patch.days) after.days = patch.days;

    const entries = latest?.entries ?? [];
    const { moves, blocked, orphaned } = remapEntries(before, after, entries, ctx.classes.filter((c) => c.templateId === templateId).map((c) => c.id));
    const periodOf = new Map(moves.map((m) => [m.entryId, m.period]));
    return {
      summary: { moved: moves.length, blocked: blocked.length, orphaned: orphaned.length },
      years: latest ? [{ id: latest.year.id, save: entries.flatMap((e) => (periodOf.has(e.id) ? [{ ...e, period: periodOf.get(e.id)! }] : [])) }] : [],
      setup: { templates: [{ id: templateId, name: patch.name, mode: patch.mode, rows: patch.rows, days: patch.days ?? null }] },
      refuse: (clashes) => {
        if (blocked.length > 0) fail('failed-precondition', 'template-in-use', 'Used periods cannot become activities or intervals', { count: blocked.length });
        if (clashes.length > 0) fail('failed-precondition', 'clash', 'The new times would double-book a teacher or class', { count: clashes.length });
      },
    };
  });
  // Blocked lessons have no place in the new times yet, so clashes are counted only once none are left.
  return { ...res.summary, clashes: res.summary.blocked > 0 ? 0 : res.clashes.length, checked: res.checked };
});
