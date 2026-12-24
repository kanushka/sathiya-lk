// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { PlanItem } from '@sathiya/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/firebase', () => ({ db: {} }));
vi.mock('../../lib/callable', () => ({ call: vi.fn() }));
vi.mock('firebase/firestore', () => ({
  addDoc: vi.fn(),
  collection: vi.fn((_db: unknown, path: string) => ({ path })),
  deleteField: vi.fn(() => 'DELETE'),
  doc: vi.fn((_db: unknown, ...path: string[]) => ({ path: path.join('/') })),
  updateDoc: vi.fn(),
  writeBatch: vi.fn(),
}));

import { addDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { call } from '../../lib/callable';
import { addClass, addGrade, checkClassTemplate, copyGradePlan, saveGradePlan, saveGradeStaffing, setClassTeachers, setClassTemplate, setPlanOverride } from './api';

const plan: PlanItem[] = [{ kind: 'subject', subjectId: 's1', perWeek: 4 }];

beforeEach(() => {
  vi.clearAllMocks();
});

describe('grade writes', () => {
  it('adds a grade with an empty plan', async () => {
    await addGrade('s1', 7);
    expect(addDoc).toHaveBeenCalledWith({ path: 'schools/s1/grades' }, { number: 7, plan: [] });
  });

  it('saves a cleaned plan and staffing on one grade', async () => {
    await saveGradePlan('s1', 'g1', [{ kind: 'group', key: 'k', nameEn: ' Religion ', nameSi: ' ', optionSubjectIds: ['a'], perWeek: 3 }]);
    await saveGradeStaffing('s1', 'g1', { mode: 'subjectTeachers', specialistSubjectIds: ['x'] });
    expect(updateDoc).toHaveBeenNthCalledWith(
      1,
      { path: 'schools/s1/grades/g1' },
      { plan: [{ kind: 'group', key: 'k', nameEn: 'Religion', optionSubjectIds: ['a'], perWeek: 3 }] },
    );
    expect(updateDoc).toHaveBeenNthCalledWith(2, { path: 'schools/s1/grades/g1' }, { staffing: { mode: 'subjectTeachers' } });
  });

  it('copies a plan to every target grade in one batch', async () => {
    const update = vi.fn();
    const commit = vi.fn().mockResolvedValue(undefined);
    vi.mocked(writeBatch).mockReturnValue({ update, commit } as never);
    await copyGradePlan('s1', plan, ['g1', 'g2']);
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenCalledWith({ path: 'schools/s1/grades/g2' }, { plan });
    expect(commit).toHaveBeenCalledOnce();
  });
});

describe('class writes', () => {
  const cls = { gradeId: 'g1', name: 'A', templateId: 't1' };

  it('adds a class, including the class teacher only when set', async () => {
    await addClass('s1', cls);
    await addClass('s1', { ...cls, classTeacherId: 'tch' });
    expect(addDoc).toHaveBeenNthCalledWith(1, { path: 'schools/s1/classes' }, cls);
    expect(addDoc).toHaveBeenNthCalledWith(2, { path: 'schools/s1/classes' }, { ...cls, classTeacherId: 'tch' });
  });

  it('changes class teachers through the callable', async () => {
    const changes = [{ classId: 'c1', from: null, to: 'tch' }];
    await setClassTeachers('s1', changes, true);
    await setClassTeachers('s1', changes);
    await setClassTeachers('s1', changes, false, 'seen');
    expect(call).toHaveBeenNthCalledWith(1, 'setClassTeachers', { schoolId: 's1', changes, dryRun: true });
    expect(call).toHaveBeenNthCalledWith(2, 'setClassTeachers', { schoolId: 's1', changes });
    expect(call).toHaveBeenNthCalledWith(3, 'setClassTeachers', { schoolId: 's1', changes, checked: 'seen' });
  });

  it('changes the period template through the server, never directly', async () => {
    await checkClassTemplate('s1', ['c1', 'c2'], 't2');
    await setClassTemplate('s1', ['c1'], 't2', 'seen');
    expect(call).toHaveBeenNthCalledWith(1, 'setClassTemplate', { schoolId: 's1', classIds: ['c1', 'c2'], templateId: 't2', dryRun: true });
    expect(call).toHaveBeenNthCalledWith(2, 'setClassTemplate', { schoolId: 's1', classIds: ['c1'], templateId: 't2', checked: 'seen' });
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it('sets or removes a plan override', async () => {
    await setPlanOverride('s1', 'c1', plan);
    await setPlanOverride('s1', 'c1', null);
    expect(updateDoc).toHaveBeenNthCalledWith(1, { path: 'schools/s1/classes/c1' }, { planOverride: plan });
    expect(updateDoc).toHaveBeenNthCalledWith(2, { path: 'schools/s1/classes/c1' }, { planOverride: 'DELETE' });
  });
});
