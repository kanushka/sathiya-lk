// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/firebase', () => ({ db: {} }));
vi.mock('../../lib/callable', () => ({ call: vi.fn() }));
vi.mock('firebase/firestore', () => ({
  deleteField: vi.fn(() => 'DELETE'),
  doc: vi.fn((_db: unknown, ...path: string[]) => ({ path: path.join('/') })),
  updateDoc: vi.fn(),
}));

import { updateDoc } from 'firebase/firestore';
import { call } from '../../lib/callable';
import {
  cancelTeacherLink,
  createTeacher,
  createTeacherLink,
  decideJoinRequest,
  setJoinLink,
  unlinkTeacher,
  updateTeacher,
  type TeacherInput,
} from './api';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('teacher callables', () => {
  it('invokes each callable with its payload', async () => {
    await createTeacher('s1', { nameEn: 'A' } as unknown as TeacherInput);
    await setJoinLink('s1', 'create');
    await decideJoinRequest('s1', 'u1', 't1', 99, true);
    await createTeacherLink('s1', 't1');
    await cancelTeacherLink('s1', 't1');
    await unlinkTeacher('s1', 't1');
    expect(vi.mocked(call).mock.calls).toEqual([
      ['createTeacher', { schoolId: 's1', teacher: { nameEn: 'A' } }],
      ['setJoinLink', { schoolId: 's1', action: 'create' }],
      ['decideJoinRequest', { schoolId: 's1', uid: 'u1', teacherId: 't1', createdAt: 99, approve: true }],
      ['createTeacherLink', { schoolId: 's1', teacherId: 't1' }],
      ['cancelTeacherLink', { schoolId: 's1', teacherId: 't1' }],
      ['unlinkTeacher', { schoolId: 's1', teacherId: 't1' }],
    ]);
  });
});

describe('updateTeacher', () => {
  const base = { nameEn: 'Kamal', subjectIds: ['a'] } as unknown as TeacherInput;

  it('keeps filled optional fields', async () => {
    await updateTeacher('s1', 't1', { ...base, title: 'Mr', nameSi: 'කමල්', phone: '077', email: 'k@x.lk', minPerWeek: 0, code: 'KAM' });
    expect(updateDoc).toHaveBeenCalledWith(
      { path: 'schools/s1/teachers/t1' },
      expect.objectContaining({ nameEn: 'Kamal', title: 'Mr', nameSi: 'කමල්', phone: '077', email: 'k@x.lk', minPerWeek: 0, code: 'KAM' }),
    );
  });

  it('deletes cleared optional fields', async () => {
    await updateTeacher('s1', 't1', { ...base, code: '', title: '', nameSi: '', phone: '', email: '' } as unknown as TeacherInput);
    expect(updateDoc).toHaveBeenCalledWith(
      { path: 'schools/s1/teachers/t1' },
      expect.objectContaining({ code: 'DELETE', title: 'DELETE', nameSi: 'DELETE', phone: 'DELETE', email: 'DELETE', minPerWeek: 'DELETE' }),
    );
  });
});
