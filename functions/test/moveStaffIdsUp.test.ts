// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { paths } from '@sathiya/core';
import { T } from '@sathiya/core/fixtures';
import { describe, expect, it } from 'vitest';
import { adminDb, expectFnError, signUp } from './helpers';
import { seededSchool } from './seed';

async function school() {
  const r = await seededSchool();
  const check = () => r.admin.call('moveStaffIdsUp', { schoolId: r.sid, dryRun: true });
  const save = (checked: string | undefined) => r.admin.call('moveStaffIdsUp', { schoolId: r.sid, checked });
  const ids = async () => (await adminDb.collection(paths.teachers(r.sid)).get()).docs.map((d) => d.get('staffId') as string).sort();
  return { ...r, check, save, ids };
}

describe('moveStaffIdsUp', () => {
  it('previews without writing, then closes every gap in order and updates pending requests', async () => {
    const { check, save, ids, sid } = await school();
    await adminDb.doc(`${paths.joinRequests(sid)}/u1`).set({ uid: 'u1', email: 'u1@example.com', staffId: 'SCC007', teacherId: T.kumari, createdAt: 1, status: 'pending' });
    const before = await ids();
    const { staffIds, checked } = await check();
    expect(staffIds.slice(0, 2)).toEqual([
      { teacherId: T.wickramasinghe, from: 'SCC003', to: 'SCC001' },
      { teacherId: T.kumari, from: 'SCC007', to: 'SCC002' },
    ]);
    expect(await ids()).toEqual(before);
    await save(checked);
    expect(await ids()).toEqual(before.map((_, i) => `SCC${String(i + 1).padStart(3, '0')}`));
    expect((await adminDb.doc(`${paths.joinRequests(sid)}/u1`).get()).get('staffId')).toBe('SCC002');
  });

  it('refuses when the teachers changed since the check', async () => {
    const { check, save, ids, sid } = await school();
    const { checked } = await check();
    await adminDb.doc(`${paths.teachers(sid)}/${T.kumari}`).delete();
    const before = await ids();
    await expectFnError(save(checked), 'failed-precondition', 'stale');
    await expectFnError(save(undefined), 'invalid-argument', 'invalid');
    expect(await ids()).toEqual(before);
  });

  it('refuses other callers', async () => {
    const { sid } = await school();
    const other = await signUp();
    await expectFnError(other.call('moveStaffIdsUp', { schoolId: sid, dryRun: true }), 'permission-denied', 'not-allowed');
  });
});
