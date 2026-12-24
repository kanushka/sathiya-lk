// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { paths, type Entry } from '@sathiya/core';
import { C, defaultTemplate, entry, S, T, TPL } from '@sathiya/core/fixtures';
import { describe, expect, it } from 'vitest';
import { changeDraft, holdDraft, readDraft, type DraftChange, type DraftOptions, type Draft } from '../src/lib/draftTimetable';
import { adminDb } from './helpers';
import { draft, entriesOf, putEntries, seedSchool, YEAR } from './seed';

const yearRef = (sid: string, yid = YEAR) => adminDb.doc(`${paths.years(sid)}/${yid}`);
const setBusy = (sid: string, until = Date.now() + 60_000) => yearRef(sid).update({ applyingUntil: until });
const lockIds = async (sid: string, yid = YEAR) => (await adminDb.collection(`${paths.years(sid)}/${yid}/slotLocks`).get()).docs.map((d) => d.id).sort();
const refusal = (code: string) => ({ details: { code } });

const maths6A = entry('a', 0, 1, [C.c6a], [[S.maths, T.bandara]]);
const maths6B = entry('b', 0, 2, [C.c6b], [[S.maths, T.perera]]);

async function school(entries: Entry[] = [maths6A, maths6B]) {
  const sid = `draft-${Math.random().toString(36).slice(2)}`;
  await adminDb.doc(paths.school(sid)).set({ nameEn: 'Draft', status: 'active' });
  await seedSchool(sid);
  await putEntries(sid, entries);
  const change = <S>(plan: (d: Draft) => DraftChange<S>, opts: Partial<DraftOptions> = {}) => changeDraft({ sid, year: 'latest', ...opts }, plan);
  return { sid, change };
}

const moveTo = (id: string, period: number) => (d: Draft): DraftChange<string> => ({
  summary: 'moved',
  years: [{ id: YEAR, save: [{ ...d.years[0]!.entries.find((e) => e.id === id)!, period }] }],
});

describe('changeDraft: reading', () => {
  it('gives the setup and lessons of the latest year', async () => {
    const { sid, change } = await school();
    await yearRef(sid, 'y2026').set({ label: '2026', status: 'published' });
    const seen = await change((d) => ({ summary: [d.years.map((y) => [y.year.id, y.entries.map((e) => e.id)]), d.ctx.classes.length] }));
    expect(seen.summary).toEqual([[[YEAR, ['a', 'b']]], 5]);
  });

  it('gives the published year too when asked for the open years, and all years when asked for all', async () => {
    const { sid, change } = await school();
    await yearRef(sid, 'y2025').set({ label: '2025', status: 'draft' });
    await yearRef(sid, 'y2026').set({ label: '2026', status: 'published' });
    await adminDb.doc(paths.school(sid)).update({ activeYearId: 'y2026' });
    const ids = (d: Draft) => ({ summary: d.years.map((y) => y.year.id) });
    expect((await change(ids, { year: 'open' })).summary).toEqual([YEAR, 'y2026']);
    expect((await change(ids, { year: 'all' })).summary).toEqual([YEAR, 'y2026', 'y2025']);
    expect((await change(ids, { year: { id: 'y2025' } })).summary).toEqual(['y2025']);
    await expect(change(ids, { year: { id: 'nope' } })).rejects.toMatchObject(refusal('invalid'));
  });

  it('works for a school with no year', async () => {
    const { sid, change } = await school([]);
    await yearRef(sid).delete();
    await change((d) => ({ summary: d.years.length, setup: { classes: [{ id: C.c6a, classTeacherId: null }] } }));
    expect((await adminDb.doc(`${paths.classes(sid)}/${C.c6a}`).get()).get('classTeacherId')).toBeUndefined();
  });

  it('reads only the lessons that can clash when the change names the lessons it touches', async () => {
    const other = entry('other', 0, 1, [C.c12a], [[S.english, T.wijesekara]]);
    const { change } = await school([maths6A, maths6B, other]);
    const seen = await change((d) => ({ summary: d.years[0]!.entries.map((e) => e.id).sort() }), {
      touching: { lessons: [draft(0, 3, [C.c6a], [[S.maths, T.perera]])], entryIds: [] },
    });
    expect(seen.summary).toEqual(['a', 'b']);
  });

  it('stays whole when the setup it read changes before the save', async () => {
    const { sid, change } = await school();
    let removal: Promise<unknown> | undefined;
    const teachers = adminDb.collection(paths.teachers(sid));
    await change((d) => {
      removal ??= teachers.doc(T.fernando).delete();
      const known = d.ctx.teachers.some((t) => t.id === T.fernando);
      return { summary: null, years: [{ id: YEAR, save: [entry('new', 1, 1, [C.c6a], [[S.music, known ? T.fernando : null]])] }] };
    });
    await removal;
    const saved = (await entriesOf(sid)).find((e) => e.id === 'new')!;
    const committedBeforeRemoval = saved.lessons[0]!.teacherId === T.fernando;
    expect((await teachers.doc(T.fernando).get()).exists).toBe(false);
    // Either order is a valid history. What may not happen is an error or a half-written change.
    expect(saved.teacherIds).toEqual(committedBeforeRemoval ? [T.fernando] : []);
  });
});

describe('changeDraft: saving', () => {
  it('saves, adds and removes lessons and changes the setup in one go', async () => {
    const { sid, change } = await school();
    await change(() => ({
      summary: null,
      years: [{ id: YEAR, save: [{ ...maths6A, period: 3 }, { ...entry('new', 0, 1, [C.c6a], [[S.english, T.wijesekara]]), teacherIds: ['wrong'] }], remove: ['b'] }],
      setup: { classes: [{ id: C.c6b, templateId: TPL.shortFriday, classTeacherId: null }], remove: [{ kind: 'subject', id: S.pali }] },
    }));
    const byId = Object.fromEntries((await entriesOf(sid)).map((e) => [e.id, [e.period, e.teacherIds]]));
    expect(byId).toEqual({ a: [3, [T.bandara]], new: [1, [T.wijesekara]] });
    const cls = (await adminDb.doc(`${paths.classes(sid)}/${C.c6b}`).get()).data()!;
    expect(cls).toMatchObject({ name: '6B', templateId: TPL.shortFriday });
    expect(cls).not.toHaveProperty('classTeacherId');
    expect((await adminDb.doc(`${paths.subjects(sid)}/${S.pali}`).get()).exists).toBe(false);
  });

  it('a dry run writes nothing', async () => {
    const { sid, change } = await school();
    let ran = false;
    const res = await change((d) => ({ ...moveTo('a', 3)(d), onSave: async () => () => void (ran = true) }), { dryRun: true });
    expect(res).toMatchObject({ summary: 'moved', clashes: [], checked: expect.any(String) });
    expect((await entriesOf(sid)).find((e) => e.id === 'a')!.period).toBe(1);
    expect(await lockIds(sid)).toEqual([]);
    expect(ran).toBe(false);
  });

  it('refuses while an auto-fill holds the year, but still answers a dry run', async () => {
    const { sid, change } = await school();
    await setBusy(sid);
    await expect(change(moveTo('a', 3))).rejects.toMatchObject(refusal('busy'));
    await expect(change(moveTo('a', 3), { dryRun: true })).resolves.toMatchObject({ summary: 'moved' });
    await setBusy(sid, Date.now() - 1000);
    await expect(change(moveTo('a', 3))).resolves.toMatchObject({ summary: 'moved' });
  });

  it('refuses a change that would create a clash and lists it', async () => {
    const { sid, change } = await school();
    const late = { ...entry('new', 0, 1, [C.c6b], [[S.maths, T.bandara]]) };
    await expect(change(() => ({ summary: null, years: [{ id: YEAR, save: [late] }] }))).rejects.toMatchObject({
      details: { code: 'clash', conflicts: [{ kind: 'teacher', id: T.bandara, entryId: 'a' }] },
    });
    expect(await entriesOf(sid)).toHaveLength(2);
  });

  it('refuses a clash caused by the setup alone', async () => {
    const { change } = await school([maths6A, entry('c', 0, 2, [C.c6c], [[S.maths, T.bandara]])]);
    const rows = [{ type: 'period' as const, start: '07:45', end: '08:50' }, ...defaultTemplate.rows.slice(2)];
    const plan = () => ({ summary: null, setup: { templates: [{ id: TPL.default, rows }] } });
    expect((await change(plan, { dryRun: true })).clashes).toHaveLength(1);
    await expect(change(plan)).rejects.toMatchObject(refusal('clash'));
  });

  it('allows a change to a lesson whose clash was already there', async () => {
    const { sid, change } = await school([maths6A, entry('twin', 0, 1, [C.c6b], [[S.maths, T.bandara]])]);
    await change((d) => ({ summary: null, years: [{ id: YEAR, save: [{ ...d.years[0]!.entries.find((e) => e.id === 'a')!, lessons: [{ subjectId: S.science, teacherId: T.bandara }] }] }] }));
    expect((await entriesOf(sid)).find((e) => e.id === 'a')!.lessons[0]!.subjectId).toBe(S.science);
  });

  it('refuses a preview that no longer matches and accepts one that does', async () => {
    const { sid, change } = await school();
    const plan = (d: Draft) => ({ ...moveTo('a', 3)(d), basis: d.years[0]!.entries.length });
    const { checked } = await change(plan, { dryRun: true });
    await putEntries(sid, [entry('late', 4, 1, [C.c12a], [[S.english, null]])]);
    await expect(change(plan, { checked })).rejects.toMatchObject(refusal('stale'));
    const again = await change(plan, { dryRun: true });
    await expect(change(plan, { checked: again.checked })).resolves.toMatchObject({ summary: 'moved' });
  });

  it('runs the caller refusal on save only', async () => {
    const { change } = await school();
    const plan = (d: Draft): DraftChange<string> => ({
      ...moveTo('a', 3)(d),
      refuse: () => {
        throw new Error('no');
      },
    });
    await expect(change(plan, { dryRun: true })).resolves.toMatchObject({ summary: 'moved' });
    await expect(change(plan)).rejects.toThrow('no');
  });

  it('refuses more writes than one transaction should carry', async () => {
    const { change } = await school();
    const many = Array.from({ length: 460 }, (_, i) => entry(`m${i}`, 0, 20, [C.c6a], [[S.maths, null]]));
    await expect(change(() => ({ summary: null, years: [{ id: YEAR, save: many }] }))).rejects.toMatchObject(refusal('template-too-many-moves'));
  });
});

describe('changeDraft: locks and concurrent saves', () => {
  it('a one-lesson change takes its own slots, before and after', async () => {
    const { sid, change } = await school();
    await change((d) => ({ summary: null, years: [{ id: YEAR, save: [{ ...d.years[0]!.entries.find((e) => e.id === 'a')!, day: 1 as const }] }] }), {
      touching: { lessons: [draft(1, 1, [C.c6a], [[S.maths, T.bandara]])], entryIds: ['a'] },
    });
    expect(await lockIds(sid)).toEqual([`0_c_${C.c6a}`, `0_t_${T.bandara}`, `1_c_${C.c6a}`, `1_t_${T.bandara}`]);
  });

  it('a whole-year change takes the year', async () => {
    const { sid, change } = await school();
    await change(moveTo('a', 3));
    expect(await lockIds(sid)).toEqual(['all']);
  });

  it('never double-books a teacher when one-lesson and whole-year changes meet', async () => {
    const { sid, change } = await school([]);
    const lesson = (id: string, classId: string) => entry(id, 0, 1, [classId], [[S.maths, T.bandara]]);
    const save = (e: Entry) => () => ({ summary: null, years: [{ id: YEAR, save: [e] }] });
    const [one, two, whole] = [lesson('one', C.c6a), lesson('two', C.c6b), lesson('whole', C.c12a)];
    const results = await Promise.allSettled([
      change(save(one), { touching: { lessons: [one], entryIds: [] } }),
      change(save(two), { touching: { lessons: [two], entryIds: [] } }),
      change(save(whole)),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of results) if (r.status === 'rejected') expect(r.reason).toMatchObject(refusal('clash'));
    expect(await entriesOf(sid)).toHaveLength(1);
    // The emulator settles each lock deadlock only after a few seconds.
  }, 60_000);
});

describe('holdDraft', () => {
  it('holds the lease before it reads, writes in chunks and lets go', async () => {
    const { sid, change } = await school();
    const res = await holdDraft(sid, YEAR, async (d) => {
      expect((await yearRef(sid).get()).get('applyingUntil')).toBeGreaterThan(Date.now());
      await expect(change(moveTo('a', 3))).rejects.toMatchObject(refusal('busy'));
      expect(d.years[0]!.entries.map((e) => e.id)).toEqual(['a', 'b']);
      return { save: [draft(2, 1, [C.c6a], [[S.english, T.wijesekara]])], remove: ['b'] };
    });
    expect(res).toEqual({ written: 1, deleted: 1 });
    expect((await entriesOf(sid)).map((e) => e.teacherIds).sort()).toEqual([[T.bandara], [T.wijesekara]]);
    expect((await yearRef(sid).get()).get('applyingUntil')).toBeUndefined();
  });

  it('lets go when the work fails, and refuses a held or unknown year', async () => {
    const { sid } = await school();
    await expect(
      holdDraft(sid, YEAR, () => {
        throw new Error('no');
      }),
    ).rejects.toThrow('no');
    expect((await yearRef(sid).get()).get('applyingUntil')).toBeUndefined();
    await setBusy(sid);
    await expect(holdDraft(sid, YEAR, () => ({ save: [], remove: [] }))).rejects.toMatchObject(refusal('busy'));
    await expect(holdDraft(sid, 'nope', () => ({ save: [], remove: [] }))).rejects.toMatchObject(refusal('invalid'));
  });
});

describe('readDraft', () => {
  it('reads one year, and refuses a held or unknown one', async () => {
    const { sid } = await school();
    const d = await readDraft(sid, YEAR);
    expect(d.years[0]).toMatchObject({ year: { id: YEAR, label: '2027' }, entries: [{ id: 'a' }, { id: 'b' }] });
    await setBusy(sid);
    await expect(readDraft(sid, YEAR)).rejects.toMatchObject(refusal('busy'));
    await expect(readDraft(sid, 'nope')).rejects.toMatchObject(refusal('invalid'));
  });
});
