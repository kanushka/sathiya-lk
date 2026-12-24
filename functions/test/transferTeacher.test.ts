// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { paths, type Entry, type TemplateRow, type TransferTeacherReq, type TransferTeacherRes } from '@sathiya/core';
import { C, entry, S, T, TPL } from '@sathiya/core/fixtures';
import { describe, expect, it } from 'vitest';
import { linkTeacher } from '../src/lib/linkTeacher';
import { syncClaims } from '../src/lib/claims';
import { runTx } from '../src/lib/tx';
import { adminAuth, adminDb, expectFnError, signUp, type Client } from './helpers';
import { draft, entriesOf, putEntries, seededSchool, YEAR } from './seed';

const from = T.perera; // SCC024, class teacher of 6B
const to = T.kumara; // SCC038, no class
const lessons: Entry[] = [
  entry('a', 0, 1, [C.c6b], [[S.maths, from]]),
  entry('b', 1, 2, [C.c6a], [[S.science, from]]),
  entry('clash', 2, 3, [C.c6b], [[S.maths, from]]),
  entry('own', 2, 3, [C.c6a], [[S.health, to]]),
];

async function school(entries = lessons) {
  const r = await seededSchool();
  await putEntries(r.sid, entries);
  const check = (toTeacherId: string | null = null, teacherId: string = from): Promise<TransferTeacherRes> =>
    r.admin.call('transferTeacher', { schoolId: r.sid, teacherId, toTeacherId, moveIds: true, dryRun: true });
  const save = async (toTeacherId: string | null = null, extra: Partial<TransferTeacherReq> = {}) => {
    const { checked } = await check(toTeacherId, extra.teacherId);
    return r.admin.call('transferTeacher', { schoolId: r.sid, teacherId: from, toTeacherId, moveIds: false, checked, ...extra });
  };
  return { ...r, check, save };
}

const teacherDoc = (sid: string, id: string) => adminDb.doc(`${paths.teachers(sid)}/${id}`).get();
const staffId = async (sid: string, id: string) => (await teacherDoc(sid, id)).get('staffId') as string | undefined;
const classTeacher = async (sid: string, id: string) => (await adminDb.doc(`${paths.classes(sid)}/${id}`).get()).get('classTeacherId') as string | undefined;
const holders = async (sid: string, yid = YEAR) => Object.fromEntries((await entriesOf(sid, yid)).map((e) => [e.id, e.lessons[0]!.teacherId]));

async function link(sid: string, teacherId: string, user: Client): Promise<void> {
  await runTx((tx) => linkTeacher(tx, sid, teacherId, user.uid, {}));
  await syncClaims(user.uid);
  await user.auth.currentUser!.getIdToken(true);
}

describe('transferTeacher', () => {
  it('dry run reports what would change and writes nothing', async () => {
    const { check, sid } = await school();
    const res = await check(to);
    expect(res.years).toMatchObject([{ yearId: YEAR, label: '2027', lessons: 3, moved: 2, busy: [{ day: 2, period: 3 }] }]);
    expect(res.classes).toEqual([{ classId: C.c6b, teacherId: to }]);
    expect(res.staffIds![0]).toEqual({ teacherId: T.rizan, from: 'SCC031', to: 'SCC030' });
    expect((await teacherDoc(sid, from)).exists).toBe(true);
    expect(await holders(sid)).toMatchObject({ a: from, b: from, clash: from });
  });

  it('hands the lessons and class to another teacher, leaving clashes empty, and removes the teacher', async () => {
    const { save, sid } = await school();
    await save(to);
    expect(await holders(sid)).toEqual({ a: to, b: to, clash: null, own: to });
    expect((await entriesOf(sid)).every((e) => !e.teacherIds.includes(from))).toBe(true);
    expect(await classTeacher(sid, C.c6b)).toBe(to);
    expect((await teacherDoc(sid, from)).exists).toBe(false);
    expect(await staffId(sid, T.rizan)).toBe('SCC031');
  });

  it('leaves the lessons and the class without a teacher when nobody is chosen', async () => {
    const { save, sid } = await school();
    await save(null);
    expect(await holders(sid)).toEqual({ a: null, b: null, clash: null, own: to });
    expect(await classTeacher(sid, C.c6b)).toBeUndefined();
  });

  it('leaves the class without a teacher when the chosen teacher already has one', async () => {
    const { save, sid } = await school();
    await save(T.bandara);
    expect(await classTeacher(sid, C.c6b)).toBeUndefined();
    expect(await classTeacher(sid, C.c6a)).toBe(T.bandara);
  });

  it('moves the staff IDs above the leaver up and updates pending join requests', async () => {
    const { save, sid } = await school();
    const request = (uid: string, teacherId: string, id: string, status = 'pending') =>
      adminDb.doc(`${paths.joinRequests(sid)}/${uid}`).set({ uid, email: `${uid}@example.com`, staffId: id, teacherId, createdAt: 1, status });
    await Promise.all([request('u1', T.rizan, 'SCC031'), request('u2', from, 'SCC024'), request('u3', T.kumari, 'SCC007'), request('u4', T.rizan, 'SCC031', 'rejected')]);
    await save(null, { moveIds: true });
    expect(await Promise.all([staffId(sid, T.kumari), staffId(sid, T.rizan), staffId(sid, T.senanayake)])).toEqual(['SCC007', 'SCC030', 'SCC057']);
    const ids = (await adminDb.collection(paths.teachers(sid)).get()).docs.map((d) => d.get('staffId') as string);
    expect(new Set(ids).size).toBe(ids.length);
    const requests = Object.fromEntries((await adminDb.collection(paths.joinRequests(sid)).get()).docs.map((d) => [d.id, d.get('staffId') as string]));
    expect(requests).toEqual({ u1: 'SCC030', u3: 'SCC007', u4: 'SCC031' });
  });

  it('offers no staff ID move for a teacher with an old prefix', async () => {
    const { check, save, sid } = await school();
    await adminDb.doc(`${paths.teachers(sid)}/${from}`).update({ staffId: 'OLD024' });
    expect((await check()).staffIds).toBeNull();
    await save(null, { moveIds: true });
    expect(await staffId(sid, T.rizan)).toBe('SCC031');
  });

  it('changes the published year too, but no other year', async () => {
    const { check, save, sid } = await school();
    await adminDb.doc(`${paths.years(sid)}/y2026`).set({ label: '2026', status: 'published' });
    await adminDb.doc(`${paths.years(sid)}/y2025`).set({ label: '2025', status: 'published' });
    await adminDb.doc(paths.school(sid)).update({ activeYearId: 'y2026' });
    await putEntries(sid, [lessons[0]!], 'y2026');
    await putEntries(sid, [lessons[0]!], 'y2025');
    expect((await check(to)).years.map((y) => [y.label, y.lessons])).toEqual([['2027', 3], ['2026', 1]]);
    await save(to);
    expect(await holders(sid, 'y2026')).toEqual({ a: to });
    expect(await holders(sid, 'y2025')).toEqual({ a: from });
  });

  it('works for a school with no year and a teacher with no lessons', async () => {
    const { save, sid } = await school([]);
    await adminDb.doc(`${paths.years(sid)}/${YEAR}`).delete();
    await save(null, { teacherId: T.rizan });
    expect((await teacherDoc(sid, T.rizan)).exists).toBe(false);
  });

  it('removes a linked teacher from this school and deletes their open links', async () => {
    const { save, sid } = await school();
    const user = await signUp();
    await link(sid, from, user);
    await adminDb.doc(`${paths.teacherLinks()}/${sid}-l`).set({ sid, teacherId: from, expiresAt: Date.now() + 60_000 });
    await save(to);
    expect((await adminDb.doc(`${paths.members(sid)}/${user.uid}`).get()).exists).toBe(false);
    expect((await adminDb.doc(`${paths.teacherLinks()}/${sid}-l`).get()).exists).toBe(false);
    expect((await adminAuth.getUser(user.uid)).customClaims).toEqual({});
  });

  it('keeps a leaving admin as admin', async () => {
    const { admin, save, sid } = await school();
    await link(sid, from, admin);
    await save(null);
    const member = await adminDb.doc(`${paths.members(sid)}/${admin.uid}`).get();
    expect(member.data()).toMatchObject({ role: 'admin' });
    expect(member.get('teacherId')).toBeUndefined();
  });

  it('refuses when the lessons, classes or teachers changed since the check, and signs nobody out', async () => {
    const { admin, check, sid } = await school();
    const user = await signUp();
    await link(sid, from, user);
    const { checked } = await check(to);
    const save = (value: string | undefined) => admin.call('transferTeacher', { schoolId: sid, teacherId: from, toTeacherId: to, moveIds: true, checked: value });
    await putEntries(sid, [entry('new', 4, 1, [C.c6b], [[S.maths, from]])]);
    await expectFnError(save(checked), 'failed-precondition', 'stale');
    const second = (await check(to)).checked;
    await adminDb.doc(`${paths.teachers(sid)}/late`).set({ staffId: 'SCC059', name: 'Late', isPrimary: false, subjectIds: [], grades: [], maxPerDay: 7 });
    await expectFnError(save(second), 'failed-precondition', 'stale');
    const third = (await check(to)).checked;
    await adminDb.doc(`${paths.classes(sid)}/${C.c6c}`).update({ classTeacherId: to });
    await expectFnError(save(third), 'failed-precondition', 'stale');
    await expectFnError(save(undefined), 'invalid-argument', 'invalid');
    expect((await teacherDoc(sid, from)).exists).toBe(true);
    await expect(user.claims()).resolves.toMatchObject({ schools: { [sid]: { t: from } } });
  });

  it('refuses when new period times make the chosen teacher busy, then leaves that lesson empty', async () => {
    const { admin, check, save, sid } = await school([entry('a', 0, 1, [C.c6b], [[S.maths, from]]), entry('next', 0, 2, [C.c6c], [[S.health, to]])]);
    const before = await check(to);
    expect(before.years[0]!.busy).toEqual([]);
    const ref = adminDb.doc(`${paths.templates(sid)}/${TPL.default}`);
    const rows = (await ref.get()).get('rows') as TemplateRow[];
    const [first, second] = rows.filter((r) => r.type === 'period');
    await ref.update({ rows: rows.map((r) => (r === first ? { ...r, end: second!.end } : r)) });
    await expectFnError(admin.call('transferTeacher', { schoolId: sid, teacherId: from, toTeacherId: to, moveIds: false, checked: before.checked }), 'failed-precondition', 'stale');
    await save(to);
    expect(await holders(sid)).toEqual({ a: null, next: to });
  });

  it('refuses while an auto-fill is being saved', async () => {
    const { save, sid } = await school();
    await adminDb.doc(`${paths.years(sid)}/${YEAR}`).update({ applyingUntil: Date.now() + 60_000 });
    await expectFnError(save(to), 'failed-precondition', 'busy');
    expect(await holders(sid)).toMatchObject({ a: from });
  });

  it('never double-books the chosen teacher against a lesson saved at the same time', async () => {
    const { admin, save, sid } = await school();
    await Promise.allSettled([save(to), admin.call('saveEntry', { schoolId: sid, yearId: YEAR, entry: draft(0, 1, [C.c6a], [[S.english, to]]) })]);
    const monday = (await entriesOf(sid)).filter((e) => e.day === 0 && e.period === 1 && e.teacherIds.includes(to));
    expect(monday.length).toBeLessThanOrEqual(1);
  });

  it('rejects bad requests and other callers', async () => {
    const { admin, check, sid } = await school();
    await expectFnError(check(from), 'invalid-argument', 'invalid');
    await expectFnError(check('nobody'), 'failed-precondition', 'stale');
    await expectFnError(check(null, 'nobody'), 'not-found', 'invalid');
    const other = await signUp();
    const req = { schoolId: sid, teacherId: from, toTeacherId: null, moveIds: false, dryRun: true };
    await expectFnError(other.call('transferTeacher', req), 'permission-denied', 'not-allowed');
    await expectFnError(admin.call('transferTeacher', { ...req, moveIds: 'yes' as never }), 'invalid-argument', 'invalid');
  });
});
