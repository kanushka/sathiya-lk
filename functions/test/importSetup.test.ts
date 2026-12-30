// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { importFingerprint, paths, subjectsFingerprint, type ImportRow, type SubjectColumn, type TeacherColumn } from '@sathiya/core';
import { describe, expect, it } from 'vitest';
import { adminDb, adminWithSchool, expectFnError, signUp, teacherInput } from './helpers';

const sub = (row: number, cells: Partial<Record<SubjectColumn, string>>): ImportRow<SubjectColumn> => ({ row, cells });
const tch = (row: number, cells: Partial<Record<TeacherColumn, string>>): ImportRow<TeacherColumn> => ({ row, cells });
const NONE = subjectsFingerprint([]);

async function schoolWithoutSubjects() {
  const school = await adminWithSchool();
  await adminDb.recursiveDelete(adminDb.collection(paths.subjects(school.sid)));
  return school;
}

describe('importSetup', () => {
  it('imports subjects and teachers with resolved subject ids', async () => {
    const { admin, sid } = await schoolWithoutSubjects();
    const res = await admin.call('importSetup', {
      schoolId: sid,
      subjectsVersion: NONE,
      subjects: [sub(2, { nameEn: 'Robotics', short: 'ROB' }), sub(3, { nameEn: 'Chess', nameSi: 'චෙස්' })],
      teachers: [
        tch(2, { name: 'Nimal Silva', subjects: 'ROB', grades: '6-7', minPerWeek: '12' }),
        tch(3, { name: 'Kamala Perera', isPrimary: 'yes', grades: '6' }),
      ],
    });
    expect(res.subjectIds).toHaveLength(2);
    expect(res.notCreated).toEqual([]);
    expect(res.teachers).toHaveLength(2);

    const rob = (await adminDb.doc(`${paths.subjects(sid)}/${res.subjectIds[0]}`).get()).data()!;
    expect(rob).toMatchObject({ nameEn: 'Robotics', short: 'ROB' });
    expect(rob.color).toEqual(expect.any(String));
    const chess = (await adminDb.doc(`${paths.subjects(sid)}/${res.subjectIds[1]}`).get()).data()!;
    expect(chess).toMatchObject({ nameEn: 'Chess', nameSi: 'චෙස්' });

    const [t1, t2] = res.teachers;
    expect(t1).not.toHaveProperty('password');
    const doc1 = (await adminDb.doc(`${paths.teachers(sid)}/${t1!.teacherId}`).get()).data()!;
    expect(doc1).toMatchObject({ staffId: t1!.staffId, name: 'Nimal Silva', subjectIds: [res.subjectIds[0]], grades: [6, 7], minPerWeek: 12 });
    const doc2 = (await adminDb.doc(`${paths.teachers(sid)}/${t2!.teacherId}`).get()).data()!;
    expect(doc2).toMatchObject({ isPrimary: true, subjectIds: [] });
    expect(doc2).not.toHaveProperty('minPerWeek');
    expect(doc1.uid).toBeUndefined();
    expect((await adminDb.collection(paths.members(sid)).get()).size).toBe(1);
  });

  it('skips subjects the school already has and leaves them unchanged', async () => {
    const { admin, sid } = await schoolWithoutSubjects();
    const art = { nameEn: 'Art', nameSi: 'චිත්‍ර', short: 'Art', color: '#000000' };
    const ref = adminDb.doc(`${paths.subjects(sid)}/s-art`);
    await ref.set(art);
    const res = await admin.call('importSetup', {
      schoolId: sid,
      subjectsVersion: subjectsFingerprint([{ id: 's-art', ...art }]),
      subjects: [sub(2, { nameEn: 'art', nameSi: 'කලාව', short: 'Drw' })],
      teachers: [tch(2, { name: 'A', grades: '6', subjects: 'Drw' })],
    });
    expect(res.subjectIds).toEqual([]);
    expect(res.teachers).toHaveLength(1);
    expect((await ref.get()).data()).toEqual(art);
    expect((await adminDb.collection(paths.subjects(sid)).get()).size).toBe(1);
    const teacher = (await adminDb.doc(`${paths.teachers(sid)}/${res.teachers[0]!.teacherId}`).get()).data()!;
    expect(teacher.subjectIds).toEqual(['s-art']);
  });

  it('continues auto staff IDs after existing teachers', async () => {
    const { admin, sid } = await schoolWithoutSubjects();
    await admin.call('createTeacher', { schoolId: sid, teacher: teacherInput('SCC007') });
    const res = await admin.call('importSetup', {
      schoolId: sid,
      subjectsVersion: NONE,
      subjects: [sub(2, { nameEn: 'Art' })],
      teachers: [tch(2, { name: 'A', grades: '6', subjects: 'Art' }), tch(3, { name: 'B', grades: '6', subjects: 'Art' })],
    });
    expect(res.teachers.map((t) => t.staffId)).toEqual(['SCC008', 'SCC009']);
  });

  it('imports Sinhala-only subjects and teachers and returns both names for slips', async () => {
    const { admin, sid } = await schoolWithoutSubjects();
    const res = await admin.call('importSetup', {
      schoolId: sid,
      subjectsVersion: NONE,
      subjects: [sub(2, { nameSi: 'දහම් පාසල' })],
      teachers: [tch(2, { nameSi: 'ජී. ජයසේකර', code: 'GJ', subjects: 'දහම් පාසල', grades: '6' }), tch(3, { name: 'N. Perera', nameSi: 'එන්. පෙරේරා', isPrimary: 'yes', grades: '6' })],
    });
    expect((await adminDb.doc(`${paths.subjects(sid)}/${res.subjectIds[0]}`).get()).data()).toMatchObject({ nameEn: '', nameSi: 'දහම් පාසල', short: 'දහම්' });
    expect(res.teachers.map(({ name, nameSi }) => ({ name, nameSi }))).toEqual([
      { name: '', nameSi: 'ජී. ජයසේකර' },
      { name: 'N. Perera', nameSi: 'එන්. පෙරේරා' },
    ]);
  });

  it('rejects an import with errors and writes nothing', async () => {
    const { admin, sid } = await schoolWithoutSubjects();
    const err = await admin
      .call('importSetup', {
        schoolId: sid,
        subjectsVersion: NONE,
        subjects: [sub(2, { nameEn: 'Music' })],
        teachers: [tch(2, { name: 'X', grades: '6', subjects: 'Nope' })],
      })
      .then(
        () => null,
        (e: { code?: string; details?: { code?: string; errors?: unknown[] } }) => e,
      );
    expect(err?.code).toBe('functions/invalid-argument');
    expect(err?.details?.code).toBe('invalid');
    expect(err?.details?.errors).toContainEqual(expect.objectContaining({ sheet: 'teachers', row: 2, code: 'unknownSubject' }));
    expect((await adminDb.collection(paths.subjects(sid)).where('nameEn', '==', 'Music').get()).size).toBe(0);
    expect((await adminDb.collection(paths.teachers(sid)).get()).size).toBe(0);
  });

  it('stores an explicit code and leaves a blank one unset', async () => {
    const { admin, sid } = await schoolWithoutSubjects();
    const res = await admin.call('importSetup', {
      schoolId: sid,
      subjectsVersion: NONE,
      subjects: [],
      teachers: [tch(2, { name: 'A. G. Perera', code: 'agp', grades: '6' }), tch(3, { name: 'Nimal Silva', grades: '6' })],
    });
    const [t1, t2] = await Promise.all(res.teachers.map(async (t) => (await adminDb.doc(`${paths.teachers(sid)}/${t.teacherId}`).get()).data()!));
    expect(t1).toMatchObject({ code: 'AGP' });
    expect(t2).not.toHaveProperty('code');
  });

  it('rejects a code that matches an existing teacher\'s derived code', async () => {
    const { admin, sid } = await schoolWithoutSubjects();
    await admin.call('createTeacher', { schoolId: sid, teacher: teacherInput('SCC001') });
    const err = await admin
      .call('importSetup', { schoolId: sid, subjectsVersion: NONE, subjects: [], teachers: [tch(2, { name: 'Other', code: 'kp', grades: '6' })] })
      .then(
        () => null,
        (e: { details?: { errors?: unknown[] } }) => e,
      );
    expect(err?.details?.errors).toContainEqual(expect.objectContaining({ code: 'codeTaken', row: 2, column: 'code' }));
  });

  it('re-checks staff IDs against fresh server state', async () => {
    const { admin, sid } = await schoolWithoutSubjects();
    await admin.call('createTeacher', { schoolId: sid, teacher: teacherInput('SCC040') });
    const err = await admin
      .call('importSetup', { schoolId: sid, subjectsVersion: NONE, subjects: [], teachers: [tch(2, { staffId: 'SCC040', name: 'Dup', grades: '6', subjects: 's-maths' })] })
      .then(
        () => null,
        (e: { details?: { errors?: unknown[] } }) => e,
      );
    expect(err?.details?.errors).toContainEqual(expect.objectContaining({ code: 'staffIdTaken', row: 2 }));
  });

  it('refuses when subjects changed since the client checked the file', async () => {
    const { admin, sid } = await schoolWithoutSubjects();
    const art = { id: 's-new', nameEn: 'Art', short: 'Art' };
    await adminDb.doc(`${paths.subjects(sid)}/s-new`).set({ nameEn: 'Art', short: 'Art', color: '#000000' });
    const body = { schoolId: sid, subjects: [], teachers: [tch(2, { name: 'A', grades: '6', subjects: 'Art' })] };
    for (const subjectsVersion of [NONE, subjectsFingerprint([art, { id: 's-gone', nameEn: 'Gone', short: 'Gon' }])]) {
      const err = await admin.call('importSetup', { ...body, subjectsVersion }).then(
        () => null,
        (e: { code?: string; details?: { code?: string; errors?: unknown[] } }) => e,
      );
      expect(err?.code).toBe('functions/invalid-argument');
      expect(err?.details?.code).toBe('invalid');
      expect(err?.details?.errors).toEqual([{ sheet: 'file', row: null, column: null, code: 'subjectsChanged' }]);
    }
    expect((await adminDb.collection(paths.teachers(sid)).get()).size).toBe(0);
    const res = await admin.call('importSetup', { ...body, subjectsVersion: subjectsFingerprint([art]) });
    expect(res.teachers).toHaveLength(1);
  });

  it('refuses when a subject was renamed since the client checked the file', async () => {
    const { admin, sid } = await schoolWithoutSubjects();
    const ref = adminDb.doc(`${paths.subjects(sid)}/s-art`);
    await ref.set({ nameEn: 'Art', short: 'Art', color: '#000000' });
    const subjectsVersion = subjectsFingerprint([{ id: 's-art', nameEn: 'Art', short: 'Art' }]);
    await ref.update({ nameEn: 'Drawing', short: 'Drw' });
    const err = await admin
      .call('importSetup', { schoolId: sid, subjectsVersion, subjects: [], teachers: [tch(2, { name: 'A', grades: '6', subjects: 'Art' })] })
      .then(
        () => null,
        (e: { details?: { errors?: unknown[] } }) => e,
      );
    expect(err?.details?.errors).toEqual([{ sheet: 'file', row: null, column: null, code: 'subjectsChanged' }]);
    expect((await adminDb.collection(paths.teachers(sid)).get()).size).toBe(0);
  });

  it('refuses the same file again within 24 hours', async () => {
    const { admin, sid } = await schoolWithoutSubjects();
    const body = { schoolId: sid, subjectsVersion: NONE, subjects: [], teachers: [tch(2, { name: 'A', grades: '6', isPrimary: 'yes' }), tch(3, { name: 'B', grades: '6', isPrimary: 'yes' })] };
    expect((await admin.call('importSetup', body)).teachers).toHaveLength(2);
    const err = await admin.call('importSetup', body).then(
      () => null,
      (e: { code?: string; details?: { code?: string; errors?: unknown[] } }) => e,
    );
    expect(err?.code).toBe('functions/invalid-argument');
    expect(err?.details?.code).toBe('invalid');
    expect(err?.details?.errors).toEqual([{ sheet: 'file', row: null, column: null, code: 'alreadyImported' }]);
    expect((await adminDb.collection(paths.teachers(sid)).get()).size).toBe(2);
    const markers = await adminDb.collection(paths.imports(sid)).get();
    expect(markers.docs.map((d) => d.id)).toEqual([importFingerprint(body)]);
    expect(markers.docs[0]!.data()).toMatchObject({ createdAt: expect.any(Number), subjects: 0, teachers: 2 });
  });

  it('imports the same file again once the marker is over 24 hours old', async () => {
    const { admin, sid } = await schoolWithoutSubjects();
    const body = { schoolId: sid, subjectsVersion: NONE, subjects: [], teachers: [tch(2, { name: 'A', grades: '6', isPrimary: 'yes' })] };
    const marker = adminDb.doc(`${paths.imports(sid)}/${importFingerprint(body)}`);
    const old = Date.now() - 25 * 60 * 60 * 1000;
    await marker.set({ createdAt: old, createdBy: 'someone', subjects: 0, teachers: 1 });
    expect((await admin.call('importSetup', body)).teachers).toHaveLength(1);
    expect((await marker.get()).data()!.createdAt).toBeGreaterThan(old);
  });

  it('refuses non-admins, oversized and empty imports, unknown columns', async () => {
    const { admin, sid } = await schoolWithoutSubjects();
    const stranger = await signUp();
    await expectFnError(stranger.call('importSetup', { schoolId: sid, subjectsVersion: NONE, subjects: [sub(2, { nameEn: 'X' })], teachers: [] }), 'permission-denied', 'not-allowed');
    const many = Array.from({ length: 201 }, (_, i) => sub(i + 2, { nameEn: `S${i}` }));
    await expectFnError(admin.call('importSetup', { schoolId: sid, subjectsVersion: NONE, subjects: many, teachers: [] }), 'invalid-argument', 'invalid');
    await expectFnError(admin.call('importSetup', { schoolId: sid, subjectsVersion: NONE, subjects: [], teachers: [] }), 'invalid-argument', 'invalid');
    await expectFnError(admin.call('importSetup', { schoolId: sid, subjectsVersion: NONE, subjects: [{ row: 2, cells: { bogus: 'x' } }] as never, teachers: [] }), 'invalid-argument', 'invalid');
    await expectFnError(admin.call('importSetup', { schoolId: sid, subjectsVersion: NONE, subjects: [{ row: 1, cells: { nameEn: 'x' } }] as never, teachers: [] }), 'invalid-argument', 'invalid');
  });

  it('rejects malformed request shapes', async () => {
    const { admin, sid } = await schoolWithoutSubjects();
    const bad = (body: Record<string, unknown>) => expectFnError(admin.call('importSetup', { schoolId: sid, subjectsVersion: NONE, ...body } as never), 'invalid-argument', 'invalid');
    await bad({ subjects: [{ row: 2, cells: { nameEn: 5 } }], teachers: [] });
    await bad({ subjects: [{ row: 2, cells: { nameEn: 'x'.repeat(501) } }], teachers: [] });
    await bad({ subjects: [{ row: 2, cells: [] }], teachers: [] });
    await bad({ subjects: [{ row: 2, cells: null }], teachers: [] });
    await bad({ subjects: [sub(2, { nameEn: 'X' })] });
    await bad({ subjectsVersion: undefined, subjects: [sub(2, { nameEn: 'X' })], teachers: [] });
    await bad({ subjectsVersion: ['s1'], subjects: [sub(2, { nameEn: 'X' })], teachers: [] });
    await bad({ subjectsVersion: 'x'.repeat(65), subjects: [sub(2, { nameEn: 'X' })], teachers: [] });
    await bad({ subjects: [], teachers: Array.from({ length: 201 }, (_, i) => tch(i + 2, { name: `T${i}` })) });
  });
});
