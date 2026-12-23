// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { paths, type SetClassTemplateRes } from '@sathiya/core';
import { C, entry, S, T, TPL } from '@sathiya/core/fixtures';
import { describe, expect, it } from 'vitest';
import { adminDb, expectFnError, signUp, type Client } from './helpers';
import { entriesOf, publishedSeed, putEntries, seededSchool, YEAR } from './seed';

const change = (c: Client, sid: string, classIds: string[], templateId: string, dryRun?: boolean) =>
  c.call('setClassTemplate', { schoolId: sid, classIds, templateId, ...(dryRun ? { dryRun } : {}) }) as Promise<SetClassTemplateRes>;
const templateOf = async (sid: string, id: string) => (await adminDb.doc(`${paths.classes(sid)}/${id}`).get()).get('templateId') as string;

describe('setClassTemplate', () => {
  it('checks without writing, then saves and keeps every period number', async () => {
    const { admin, sid } = await seededSchool();
    await putEntries(sid, [entry('e1', 0, 5, [C.c1a], [[S.maths, T.wickramasinghe]])]);
    await expect(change(admin, sid, [C.c1a], TPL.default, true)).resolves.toMatchObject({ classIds: [C.c1a], lessons: 1, outside: [], clashes: [] });
    expect(await templateOf(sid, C.c1a)).toBe(TPL.primary);
    await change(admin, sid, [C.c1a], TPL.default);
    expect(await templateOf(sid, C.c1a)).toBe(TPL.default);
    expect((await entriesOf(sid))[0]).toMatchObject({ day: 0, period: 5 });
  });

  it('refuses when a lesson does not fit and writes nothing', async () => {
    const { admin, sid } = await seededSchool();
    await putEntries(sid, [entry('e8', 0, 8, [C.c6a], [[S.maths, T.bandara]])]);
    await expectFnError(change(admin, sid, [C.c6a], TPL.primary), 'failed-precondition', 'template-in-use');
    expect(await templateOf(sid, C.c6a)).toBe(TPL.default);
  });

  it('refuses a new teacher clash', async () => {
    const { admin, sid } = await seededSchool();
    await putEntries(sid, [entry('a', 0, 5, [C.c6a], [[S.maths, T.perera]]), entry('b', 0, 6, [C.c6b], [[S.maths, T.perera]])]);
    await expectFnError(change(admin, sid, [C.c6b], TPL.primary), 'failed-precondition', 'template-in-use');
    await change(admin, sid, [C.c6a, C.c6b], TPL.primary);
    expect(await templateOf(sid, C.c6b)).toBe(TPL.primary);
  });

  it('needs every class of a shared lesson', async () => {
    const { admin, sid } = await seededSchool();
    await putEntries(sid, [entry('ab', 0, 1, [C.c6a, C.c6b], [[S.maths, T.perera]])]);
    await expect(change(admin, sid, [C.c6a], TPL.primary, true)).resolves.toMatchObject({ classIds: [C.c6a, C.c6b] });
    await expectFnError(change(admin, sid, [C.c6a], TPL.primary), 'failed-precondition', 'stale');
    expect(await templateOf(sid, C.c6a)).toBe(TPL.default);
  });

  it('leaves the published copies of the class and its teacher until the next publish', async () => {
    const { admin, sid } = await publishedSeed([entry('e1', 0, 5, [C.c1a], [[S.maths, T.wickramasinghe]])]);
    const start = async (path: string) => ((await adminDb.doc(path).get()).get('cells') as Array<{ start: string }>)[0]!.start;
    const both = () => Promise.all([start(paths.publishedClass(sid, YEAR, C.c1a)), start(paths.publishedTeacher(sid, YEAR, T.wickramasinghe))]);
    await change(admin, sid, [C.c1a], TPL.default);
    expect(await both()).toEqual(['10:40', '10:40']);
    await admin.call('publishYear', { schoolId: sid, yearId: YEAR });
    expect(await both()).toEqual(['10:50', '10:50']);
  });

  it('checks the latest year and names an older published one', async () => {
    const { admin, sid } = await publishedSeed([entry('e8', 0, 8, [C.c6a], [[S.maths, T.bandara]])]);
    await adminDb.doc(`${paths.years(sid)}/y2028`).set({ label: '2028', status: 'draft' });
    await expect(change(admin, sid, [C.c6a], TPL.primary, true)).resolves.toMatchObject({ lessons: 0, outside: [], olderPublished: '2027' });
    await expect(change(admin, sid, [C.c1a], TPL.default, true)).resolves.not.toHaveProperty('olderPublished');
  });

  it('waits for an auto-fill that is being saved', async () => {
    const { admin, sid } = await seededSchool();
    await adminDb.doc(`${paths.years(sid)}/${YEAR}`).update({ applyingUntil: Date.now() + 60_000 });
    await expectFnError(change(admin, sid, [C.c1a], TPL.default), 'failed-precondition', 'busy');
  });

  it('rejects unknown ids and other users', async () => {
    const { admin, sid } = await seededSchool();
    await expectFnError(change(admin, sid, [C.c1a], 'nope'), 'invalid-argument', 'invalid');
    await expectFnError(change(admin, sid, ['nope'], TPL.default), 'invalid-argument', 'invalid');
    await expectFnError(change(admin, sid, [], TPL.default), 'invalid-argument', 'invalid');
    const other = await signUp();
    await expectFnError(change(other, sid, [C.c1a], TPL.default), 'permission-denied', 'not-allowed');
  });
});
