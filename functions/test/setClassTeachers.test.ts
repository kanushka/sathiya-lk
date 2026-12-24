// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { paths, type ClassTeacherChange, type DayIndex, type Entry } from '@sathiya/core';
import { C, entry, S, T, TPL } from '@sathiya/core/fixtures';
import { describe, expect, it } from 'vitest';
import { adminDb, expectFnError, signUp } from './helpers';
import { draft, entriesOf, putEntries, seededSchool, YEAR } from './seed';

const c1b = 'c-1b';
const A = T.wickramasinghe;
const B = T.kumari;

const week = (classId: string, teacherId: string): Entry[] =>
  ([0, 1, 2, 3, 4] as DayIndex[]).flatMap((day) => [1, 2, 3].map((p) => entry(`${classId}-${day}-${p}`, day, p, [classId], [[S.maths, teacherId]])));

async function school() {
  const r = await seededSchool();
  await adminDb.doc(`${paths.classes(r.sid)}/${c1b}`).set({ gradeId: 'g-1', name: '1B', classTeacherId: B, templateId: TPL.primary });
  await putEntries(r.sid, [...week(C.c1a, A), ...week(c1b, B)]);
  const call = (changes: ClassTeacherChange[], extra: object = {}) => r.admin.call('setClassTeachers', { schoolId: r.sid, changes, ...extra });
  return { ...r, call };
}

const teacherOf = async (sid: string, classId: string) => (await adminDb.doc(`${paths.classes(sid)}/${classId}`).get()).get('classTeacherId') as string | undefined;
const holders = async (sid: string, classId: string, yid = YEAR) => [...new Set((await entriesOf(sid, yid)).filter((e) => e.classIds.includes(classId)).map((e) => e.lessons[0]!.teacherId))];

const swap: ClassTeacherChange[] = [
  { classId: C.c1a, from: A, to: B },
  { classId: c1b, from: B, to: A },
];

describe('setClassTeachers', () => {
  it('swaps two classes and their lessons in one save, keeping entry ids', async () => {
    const { call, sid } = await school();
    const before = (await entriesOf(sid)).map((e) => [e.id, e.day, e.period]).sort();
    await expect(call(swap)).resolves.toMatchObject({ classes: [{ assigned: 15, busy: [] }, { assigned: 15, busy: [] }] });
    expect(await Promise.all([teacherOf(sid, C.c1a), teacherOf(sid, c1b)])).toEqual([B, A]);
    expect(await Promise.all([holders(sid, C.c1a), holders(sid, c1b)])).toEqual([[B], [A]]);
    const after = await entriesOf(sid);
    expect(after.map((e) => [e.id, e.day, e.period]).sort()).toEqual(before);
    expect(after.every((e) => e.teacherIds.length === 1 && e.teacherIds[0] === e.lessons[0]!.teacherId)).toBe(true);
  });

  it('unassigns, then assigns someone else', async () => {
    const { call, sid } = await school();
    await expect(call([{ classId: C.c1a, from: A, to: null }])).resolves.toMatchObject({ classes: [{ unassigned: 15 }] });
    expect(await teacherOf(sid, C.c1a)).toBeUndefined();
    expect(await holders(sid, C.c1a)).toEqual([null]);
    await call([{ classId: C.c1a, from: null, to: T.rSilva }]);
    expect(await holders(sid, C.c1a)).toEqual([T.rSilva]);
  });

  it('dry run returns the summary and writes nothing', async () => {
    const { call, sid } = await school();
    await expect(call(swap, { dryRun: true })).resolves.toMatchObject({ classes: [{ assigned: 15 }, { assigned: 15 }] });
    expect(await teacherOf(sid, C.c1a)).toBe(A);
    expect(await holders(sid, C.c1a)).toEqual([A]);
  });

  it('refuses when the class teacher has changed or the new one took another class', async () => {
    const { call, sid } = await school();
    await expectFnError(call([{ classId: C.c1a, from: T.rSilva, to: null }]), 'failed-precondition', 'stale');
    await expectFnError(call([{ classId: C.c1a, from: A, to: B }]), 'failed-precondition', 'stale');
    expect(await holders(sid, C.c1a)).toEqual([A]);
  });

  it('refuses a save when the lessons changed after the dry run', async () => {
    const { call, sid } = await school();
    const { checked } = await call(swap, { dryRun: true });
    await putEntries(sid, [entry('extra', 0, 4, [C.c1a], [[S.maths, A]])]);
    await expectFnError(call(swap, { checked }), 'failed-precondition', 'stale');
    const again = await call(swap, { dryRun: true });
    await call(swap, { checked: again.checked });
    expect(await holders(sid, C.c1a)).toEqual([B]);
  });

  it('refuses while an auto-fill is being saved', async () => {
    const { call, sid } = await school();
    await adminDb.doc(`${paths.years(sid)}/${YEAR}`).update({ applyingUntil: Date.now() + 60_000 });
    await expectFnError(call(swap), 'failed-precondition', 'busy');
    expect(await teacherOf(sid, C.c1a)).toBe(A);
  });

  it('changes lessons in the latest year only', async () => {
    const { call, sid } = await school();
    await adminDb.doc(`${paths.years(sid)}/y2026`).set({ label: '2026', status: 'published' });
    await putEntries(sid, week(C.c1a, A), 'y2026');
    await call([{ classId: C.c1a, from: A, to: null }]);
    expect(await holders(sid, C.c1a, 'y2026')).toEqual([A]);
    expect(await holders(sid, C.c1a)).toEqual([null]);
  });

  it('changes only the class in a grade taught by subject teachers, and works with no year', async () => {
    const { call, sid } = await school();
    await putEntries(sid, [entry('six', 0, 1, [C.c6a], [[S.maths, T.bandara]])]);
    await call([{ classId: C.c6a, from: T.bandara, to: null }]);
    expect(await teacherOf(sid, C.c6a)).toBeUndefined();
    expect(await holders(sid, C.c6a)).toEqual([T.bandara]);
    await adminDb.doc(`${paths.years(sid)}/${YEAR}`).delete();
    await call([{ classId: C.c6a, from: null, to: T.bandara }]);
    expect(await teacherOf(sid, C.c6a)).toBe(T.bandara);
  });

  it('never double-books the new teacher against a lesson saved at the same time', async () => {
    const { admin, call, sid } = await school();
    await Promise.allSettled([
      call([{ classId: C.c1a, from: A, to: T.fernando }]),
      admin.call('saveEntry', { schoolId: sid, yearId: YEAR, entry: draft(0, 1, [C.c6a], [[S.english, T.fernando]]) }),
    ]);
    const monday = (await entriesOf(sid)).filter((e) => e.day === 0 && e.period === 1 && e.teacherIds.includes(T.fernando));
    expect(monday.length).toBeLessThanOrEqual(1);
  });

  it('rejects bad requests and other callers', async () => {
    const { call, sid } = await school();
    await expectFnError(call([]), 'invalid-argument', 'invalid');
    await expectFnError(call([swap[0]!, swap[0]!]), 'invalid-argument', 'invalid');
    await expectFnError(call([swap[0]!, { classId: c1b, from: B, to: B }]), 'invalid-argument', 'invalid');
    await expectFnError(call([{ classId: C.c1a, from: A, to: 'nobody' }]), 'invalid-argument', 'invalid');
    await expectFnError(call([{ classId: 'nope', from: null, to: null }]), 'invalid-argument', 'invalid');
    const other = await signUp();
    await expectFnError(other.call('setClassTeachers', { schoolId: sid, changes: swap }), 'permission-denied', 'not-allowed');
  });
});
