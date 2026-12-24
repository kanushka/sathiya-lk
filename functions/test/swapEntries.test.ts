// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { paths, type EntryMove } from '@sathiya/core';
import { C, entry, S, T } from '@sathiya/core/fixtures';
import { describe, expect, it } from 'vitest';
import { adminDb, expectFnError, linkedTeacher } from './helpers';
import { entriesOf, putEntries, seededSchool, YEAR } from './seed';

type Caller = Awaited<ReturnType<typeof seededSchool>>['admin'];
const swap = (c: Caller, sid: string, moves: unknown = trade) => c.call('swapEntries', { schoolId: sid, yearId: YEAR, moves } as never);

const maths = entry('maths', 0, 1, [C.c6a], [[S.maths, T.bandara]]);
const english = entry('english', 1, 5, [C.c6a], [[S.english, T.rizan]]);
const trade: EntryMove[] = [
  { entryId: 'maths', day: 1, period: 5 },
  { entryId: 'english', day: 0, period: 1 },
];
const slotsOf = async (sid: string) => Object.fromEntries((await entriesOf(sid)).map((e) => [e.id, [e.day, e.period]]));

describe('swapEntries', () => {
  it('trades the slots of two lessons and keeps everything else', async () => {
    const { admin, sid } = await seededSchool();
    await putEntries(sid, [maths, english]);
    await expect(swap(admin, sid)).resolves.toEqual({ ok: true });
    const all = await entriesOf(sid);
    expect(all.find((e) => e.id === 'maths')).toEqual({ ...maths, day: 1, period: 5 });
    expect(all.find((e) => e.id === 'english')).toEqual({ ...english, day: 0, period: 1 });
  });

  it('changes neither lesson when one of them clashes', async () => {
    const { admin, sid } = await seededSchool();
    await putEntries(sid, [maths, english, entry('x', 0, 1, [C.c6b], [[S.english, T.rizan]])]);
    const err = await swap(admin, sid).then(() => null, (e: { details?: unknown }) => e);
    expect(err?.details).toEqual({ code: 'clash', conflicts: [{ kind: 'teacher', id: T.rizan, entryId: 'x' }] });
    expect(await slotsOf(sid)).toEqual({ maths: [0, 1], english: [1, 5], x: [0, 1] });
  });

  it('refuses two moves into the same slot', async () => {
    const { admin, sid } = await seededSchool();
    await putEntries(sid, [maths, english]);
    await expectFnError(swap(admin, sid, [trade[0], { entryId: 'english', day: 1, period: 5 }]), 'failed-precondition', 'clash');
  });

  it('refuses bad input, a missing lesson and a period that does not exist', async () => {
    const { admin, sid } = await seededSchool();
    await putEntries(sid, [maths, english]);
    await expectFnError(swap(admin, sid, [trade[0]]), 'invalid-argument', 'invalid');
    await expectFnError(swap(admin, sid, [trade[0], trade[0]]), 'invalid-argument', 'invalid');
    await expectFnError(swap(admin, sid, [trade[0], { ...trade[1], entryId: '../x' }]), 'invalid-argument', 'invalid');
    await expectFnError(swap(admin, sid, [trade[0], { ...trade[1], entryId: 'gone' }]), 'not-found', 'invalid');
    await expectFnError(swap(admin, sid, [trade[0], { ...trade[1], period: 9 }]), 'invalid-argument', 'invalid');
    expect(await slotsOf(sid)).toEqual({ maths: [0, 1], english: [1, 5] });
  });

  it('waits for auto-fill and is for admins only', async () => {
    const { admin, sid } = await seededSchool();
    await putEntries(sid, [maths, english]);
    const { teacher } = await linkedTeacher(admin, sid, 'SCC101');
    await expect(swap(teacher, sid)).rejects.toMatchObject({ code: 'functions/permission-denied' });
    await adminDb.doc(`${paths.years(sid)}/${YEAR}`).update({ applyingUntil: Date.now() + 60_000 });
    await expectFnError(swap(admin, sid), 'failed-precondition', 'busy');
  });

  it('two people swapping at once leave no clash', async () => {
    const { admin, sid } = await seededSchool();
    const tamil = entry('tamil', 2, 3, [C.c6a], [[S.tamil, T.rajan]]);
    await putEntries(sid, [maths, english, tamil]);
    await Promise.allSettled([swap(admin, sid), swap(admin, sid, [{ entryId: 'maths', day: 2, period: 3 }, { entryId: 'tamil', day: 0, period: 1 }])]);
    const slots = Object.values(await slotsOf(sid)).map(String);
    expect(new Set(slots).size).toBe(3);
  });
});
