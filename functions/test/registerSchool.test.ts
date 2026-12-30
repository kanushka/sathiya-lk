// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { callables, firstYearLabel, paths, type PeriodTemplate } from '@sathiya/core';
import { httpsCallable } from 'firebase/functions';
import { describe, expect, it } from 'vitest';
import type { RegisterSchoolReq as RegisterSchoolInput } from '@sathiya/core';
import { adminDb, approve, client, expectFnError, makeSuper, schoolReq, signUp } from './helpers';

describe('unauthenticated', () => {
  it.each(Object.keys(callables).filter((n) => !['saveEntry', 'deleteEntry', 'publishYear', 'deleteSetupItem', 'reportSchool', 'sendAuthEmail', 'checkCensusNo', 'lookupCensus'].includes(n)))(
    '%s refuses a signed-out caller',
    async (name) => {
      const c = client();
      await expectFnError(httpsCallable(c.functions, name)({ schoolId: 'x' }), 'unauthenticated', 'not-allowed');
    },
  );
});

describe('registerSchool', () => {
  it('creates a pending school, admin member, default template and sets claims; directory waits for approval', async () => {
    const c = await signUp();
    const before = Date.now();
    const { schoolId } = await c.call('registerSchool', schoolReq());
    expect(schoolId).toMatch(/^[A-Za-z0-9]{20}$/);

    expect(await c.claims()).toEqual({ schools: { [schoolId]: { r: 'a' } } });

    const school = (await adminDb.doc(paths.school(schoolId)).get()).data()!;
    expect(school).toMatchObject({
      nameEn: 'Siripura Central College',
      district: 'Kurunegala',
      city: 'Siripura',
      staffPrefix: 'SCC',
      type: 'private',
      status: 'pending',
      review: { moeMatched: false },
      termsVersion: '1',
      acceptedTerms: { version: '1' },
    });
    expect(school.createdAt).toBeGreaterThanOrEqual(before);
    expect(school.acceptedTerms.at).toBeGreaterThanOrEqual(before);

    expect((await adminDb.doc(paths.directory(schoolId)).get()).exists).toBe(false);
    await approve(schoolId);
    const dir = (await adminDb.doc(paths.directory(schoolId)).get()).data();
    expect(dir).toEqual({
      nameEn: 'Siripura Central College',
      nameSi: 'සිරිපුර මධ්‍ය විද්‍යාලය',
      district: 'Kurunegala',
      city: 'Siripura',
      type: 'private',
      status: 'active',
      nameLower: 'siripura central college',
      cityLower: 'siripura',
    });

    const member = (await adminDb.doc(`${paths.members(schoolId)}/${c.uid}`).get()).data();
    expect(member).toMatchObject({ uid: c.uid, role: 'admin', name: 'Principal' });

    const tpls = await adminDb.collection(paths.templates(schoolId)).get();
    expect(tpls.size).toBe(1);
    const tpl = tpls.docs[0]!.data() as PeriodTemplate;
    expect(tpl).toMatchObject({ isDefault: true, mode: 'same', name: 'Grades 6–13', grades: [6, 7, 8, 9, 10, 11, 12, 13] });
    expect(tpl.rows.filter((r) => r.type === 'period')).toHaveLength(8);
    expect(tpl.rows.filter((r) => r.type === 'interval')).toHaveLength(1);

    const years = await adminDb.collection(paths.years(schoolId)).get();
    expect(years.size).toBe(1);
    expect(years.docs[0]!.data()).toEqual({ label: firstYearLabel(new Date()), status: 'draft' });
    expect(school.activeYearId).toBe(years.docs[0]!.id);
  });

  it('seeds only the templates for the grades a school teaches, the last primary one as default', async () => {
    const c = await signUp();
    const { schoolId } = await c.call('registerSchool', schoolReq({ grades: [1, 2, 3, 4, 5] }));
    const tpls = (await adminDb.collection(paths.templates(schoolId)).get()).docs.map((d) => d.data() as PeriodTemplate);
    expect(tpls.map((t) => t.name).sort()).toEqual(['Grade 5', 'Grades 1–2', 'Grades 3–4']);
    expect(tpls.filter((t) => t.isDefault).map((t) => t.name)).toEqual(['Grade 5']);
    const g12 = tpls.find((t) => t.name === 'Grades 1–2')!;
    expect(g12.rows[0]).toEqual({ type: 'activity', start: '07:30', end: '07:45', nameEn: 'Morning assembly', nameSi: 'උදෑසන රැස්වීම' });
    expect(g12.rows.at(-1)).toEqual({ type: 'period', start: '11:25', end: '11:45' });
  });

  const subjectsOf = async (sid: string) => (await adminDb.collection(paths.subjects(sid)).get()).docs.map((d) => d.data());

  it('adds the default subjects for the school grades', async () => {
    const c = await signUp();
    const { schoolId } = await c.call('registerSchool', schoolReq({ grades: [1, 2, 3, 4, 5] }));
    const subjects = await subjectsOf(schoolId);
    expect(subjects).toHaveLength(13);
    expect(subjects).toContainEqual({ nameEn: 'Mother Tongue', nameSi: 'මව්බස', short: 'MT', color: '#F2E2E7' });
  });

  it('counts the primary fitness time as Health & Physical Education', async () => {
    const c = await signUp();
    const { schoolId } = await c.call('registerSchool', schoolReq({ grades: [3, 4, 5] }));
    const hpe = (await adminDb.collection(paths.subjects(schoolId)).where('short', '==', 'HPE').get()).docs[0]!;
    const tpls = (await adminDb.collection(paths.templates(schoolId)).get()).docs.map((d) => d.data() as PeriodTemplate);
    expect(tpls).toHaveLength(2);
    for (const t of tpls) expect(t.rows.filter((r) => r.subjectId).map((r) => [r.nameEn, r.subjectId])).toEqual([['Physical fitness', hpe.id]]);
  });

  it('uses the platform list when it has subjects', async () => {
    const ref = adminDb.doc(paths.platform.defaultSubjects);
    await ref.set({ subjects: [{ nameEn: 'Chess', nameSi: 'චෙස්', short: 'Chs', color: '#E9E9E9' }], updatedAt: 1 });
    try {
      const c = await signUp();
      const { schoolId } = await c.call('registerSchool', schoolReq());
      expect((await subjectsOf(schoolId)).map((s) => s.nameEn)).toEqual(['Chess']);
    } finally {
      await ref.delete();
    }
  });

  it('skips malformed platform entries and stores only the subject fields, trimmed', async () => {
    const ref = adminDb.doc(paths.platform.defaultSubjects);
    const chess = { nameEn: 'Chess', nameSi: '', short: 'Chs', color: '#E9E9E9' };
    await ref.set({ subjects: [null, 'Art', { nameEn: 'No short', color: '#E9E9E9' }, { nameEn: 7, short: 'N', color: '#E9E9E9' }, { ...chess, extra: 'x' }, { nameEn: ' Yoga ', nameSi: ' යෝග ', short: ' Yog ', color: '#E9E9E9' }], updatedAt: 1 });
    try {
      const c = await signUp();
      const { schoolId } = await c.call('registerSchool', schoolReq());
      const subjects = await subjectsOf(schoolId);
      expect(subjects).toHaveLength(2);
      expect(subjects).toEqual(expect.arrayContaining([
        { nameEn: 'Chess', short: 'Chs', color: '#E9E9E9' },
        { nameEn: 'Yoga', nameSi: 'යෝග', short: 'Yog', color: '#E9E9E9' },
      ]));
    } finally {
      await ref.delete();
    }
  });

  it.each([{ subjects: 'Chess' }, { subjects: [{}] }, {}])('falls back to the built-in list for the platform document %j', async (data) => {
    const ref = adminDb.doc(paths.platform.defaultSubjects);
    await ref.set(data);
    try {
      const c = await signUp();
      const { schoolId } = await c.call('registerSchool', schoolReq({ grades: [1, 2, 3, 4, 5] }));
      expect(await subjectsOf(schoolId)).toHaveLength(13);
    } finally {
      await ref.delete();
    }
  });

  it('keeps an existing super flag', async () => {
    const c = await signUp();
    await makeSuper(c);
    const { schoolId } = await c.call('registerSchool', schoolReq());
    expect(await c.claims()).toEqual({ schools: { [schoolId]: { r: 'a' } }, super: true });
  });

  it('stores only whitelisted school fields', async () => {
    const c = await signUp();
    const req = schoolReq({ logoUrl: 'https://evil.example/x.png', termsVersion: '0' });
    const school = { ...req.school, status: 'disabled', activeYearId: 'y1', createdAt: 1 } as typeof req.school;
    const { schoolId } = await c.call('registerSchool', { ...req, school });
    const doc = (await adminDb.doc(paths.school(schoolId)).get()).data()!;
    expect(doc.logoUrl).toBeUndefined();
    expect(doc.activeYearId).not.toBe('y1');
    expect(doc).toMatchObject({ termsVersion: '1', status: 'pending', acceptedTerms: { version: '1' } });
    expect(doc.createdAt).toBeGreaterThan(1);
  });

  it('records the signup source, trimmed and limited to known keys', async () => {
    const c = await signUp();
    const before = Date.now();
    const signup = { source: ' youtube ', campaign: 'tt2027', content: 'x'.repeat(300), referrer: 'www.youtube.com', medium: '  ', evil: 'x', at: 1 };
    const req = schoolReq();
    const school = { ...req.school, signup: { source: 'forged' } } as typeof req.school;
    const { schoolId } = await c.call('registerSchool', { ...req, school, signup } as RegisterSchoolInput);
    const doc = (await adminDb.doc(paths.school(schoolId)).get()).data()!;
    expect(doc.signup).toEqual({ source: 'youtube', campaign: 'tt2027', content: 'x'.repeat(100), referrer: 'www.youtube.com', at: expect.any(Number) });
    expect(doc.signup.at).toBeGreaterThanOrEqual(before);
  });

  it('leaves signup off when none or junk is sent', async () => {
    for (const signup of [undefined, 'youtube', ['youtube'], { source: 42, medium: '' }]) {
      const c = await signUp();
      const { schoolId } = await c.call('registerSchool', { ...schoolReq(), signup } as RegisterSchoolInput);
      expect((await adminDb.doc(paths.school(schoolId)).get()).get('signup')).toBeUndefined();
    }
  });

  it('requires the current terms version from platform/config', async () => {
    const c = await signUp();
    const config = adminDb.doc(paths.platform.config);
    await config.set({ currentTermsVersion: '2026-03' });
    try {
      await expectFnError(c.call('registerSchool', schoolReq()), 'failed-precondition', 'terms-changed');
      const { schoolId } = await c.call('registerSchool', { ...schoolReq(), acceptedTermsVersion: '2026-03' });
      expect((await adminDb.doc(paths.school(schoolId)).get()).data()).toMatchObject({ termsVersion: '2026-03', acceptedTerms: { version: '2026-03' } });
    } finally {
      await config.delete();
    }
  });

  it('takes version 1 as current when platform/config has no terms version', async () => {
    const c = await signUp();
    await expectFnError(c.call('registerSchool', { ...schoolReq(), acceptedTermsVersion: '2' }), 'failed-precondition', 'terms-changed');
    await expect(c.call('registerSchool', schoolReq())).resolves.toMatchObject({ schoolId: expect.any(String) });
  });

  it('rejects invalid input', async () => {
    const c = await signUp();
    await expectFnError(c.call('registerSchool', schoolReq({ staffPrefix: 'scc1' })), 'invalid-argument', 'invalid');
    await expectFnError(c.call('registerSchool', schoolReq({ nameEn: '  ', nameSi: ' ' })), 'invalid-argument', 'invalid');
    await expectFnError(c.call('registerSchool', { ...schoolReq(), acceptedTermsVersion: '' }), 'invalid-argument', 'invalid');
  });

  it('rejects a district outside the list', async () => {
    const c = await signUp();
    await expectFnError(c.call('registerSchool', schoolReq({ district: 'Moneragala' })), 'invalid-argument', 'invalid');
    await expectFnError(c.call('registerSchool', schoolReq({ district: 'kandy' })), 'invalid-argument', 'invalid');
  });

  it('requires a city', async () => {
    const c = await signUp();
    const { city: _, ...noCity } = schoolReq().school;
    await expectFnError(c.call('registerSchool', { ...schoolReq(), school: noCity as unknown as RegisterSchoolInput['school'] }), 'invalid-argument', 'invalid');
    await expectFnError(c.call('registerSchool', schoolReq({ city: '   ' })), 'invalid-argument', 'invalid');
    await expectFnError(c.call('registerSchool', schoolReq({ city: 'x'.repeat(81) })), 'invalid-argument', 'invalid');
  });

  it('stores trimmed city, address and phone', async () => {
    const c = await signUp();
    const { schoolId } = await c.call(
      'registerSchool',
      schoolReq({ city: '  Siripura ', address: ' 12 Temple Road, Siripura ', phone: ' 037 222 3344 ' }),
    );
    const doc = (await adminDb.doc(paths.school(schoolId)).get()).data()!;
    expect(doc).toMatchObject({ city: 'Siripura', address: '12 Temple Road, Siripura', phone: '037 222 3344' });
    await approve(schoolId);
    const dir = (await adminDb.doc(paths.directory(schoolId)).get()).data()!;
    expect(dir.city).toBe('Siripura');
    expect(dir.address).toBeUndefined();
    expect(dir.phone).toBeUndefined();
  });

  it('takes the school name in English, Sinhala or both, but not neither', async () => {
    const c = await signUp();
    const { schoolId } = await c.call('registerSchool', schoolReq({ nameEn: '', nameSi: 'සිරිපුර විද්‍යාලය' }));
    expect((await adminDb.doc(paths.school(schoolId)).get()).data()).toMatchObject({ nameEn: '', nameSi: 'සිරිපුර විද්‍යාලය' });
    await approve(schoolId);
    expect((await adminDb.doc(paths.directory(schoolId)).get()).data()).toMatchObject({ nameLower: 'සිරිපුර විද්‍යාලය' });
    const other = await signUp();
    await expectFnError(other.call('registerSchool', schoolReq({ nameEn: ' ', nameSi: '' })), 'invalid-argument', 'invalid');
  });

  it('accepts a school without address and phone', async () => {
    const c = await signUp();
    const { schoolId } = await c.call('registerSchool', schoolReq());
    const doc = (await adminDb.doc(paths.school(schoolId)).get()).data()!;
    expect(doc.address).toBeUndefined();
    expect(doc.phone).toBeUndefined();
  });

  it('rejects over-length or non-string address and phone', async () => {
    const c = await signUp();
    await expectFnError(c.call('registerSchool', schoolReq({ address: 'a'.repeat(201) })), 'invalid-argument', 'invalid');
    await expectFnError(c.call('registerSchool', schoolReq({ phone: '1'.repeat(31) })), 'invalid-argument', 'invalid');
    const bad = { ...schoolReq().school, phone: 37 } as unknown as RegisterSchoolInput['school'];
    await expectFnError(c.call('registerSchool', { ...schoolReq(), school: bad }), 'invalid-argument', 'invalid');
  });
});
