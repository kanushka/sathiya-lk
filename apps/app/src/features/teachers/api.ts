// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { paths, type CreateTeacherLinkRes, type CreateTeacherRes, type SetJoinLinkRes, type Teacher, type MoveStaffIdsUpRes, type TransferTeacherRes } from '@sathiya/core';
import { deleteField, doc, updateDoc } from 'firebase/firestore';
import { call } from '../../lib/callable';
import { db } from '../../lib/firebase';

export type TeacherInput = Omit<Teacher, 'id' | 'uid' | 'lastLoginAt' | 'inviteExpiresAt'>;

export function createTeacher(schoolId: string, teacher: TeacherInput): Promise<CreateTeacherRes> {
  return call('createTeacher', { schoolId, teacher });
}

export async function setJoinLink(schoolId: string, action: 'create' | 'off'): Promise<SetJoinLinkRes> {
  return call('setJoinLink', { schoolId, action });
}

export async function decideJoinRequest(schoolId: string, uid: string, teacherId: string, createdAt: number, approve: boolean): Promise<void> {
  await call('decideJoinRequest', { schoolId, uid, teacherId, createdAt, approve });
}

export function createTeacherLink(schoolId: string, teacherId: string): Promise<CreateTeacherLinkRes> {
  return call('createTeacherLink', { schoolId, teacherId });
}

export async function cancelTeacherLink(schoolId: string, teacherId: string): Promise<void> {
  await call('cancelTeacherLink', { schoolId, teacherId });
}

export async function unlinkTeacher(schoolId: string, teacherId: string): Promise<void> {
  await call('unlinkTeacher', { schoolId, teacherId });
}

export async function updateTeacher(schoolId: string, teacherId: string, teacher: TeacherInput): Promise<void> {
  const { staffId: _, code, title, nameSi, phone, email, minPerWeek, ...rest } = teacher;
  await updateDoc(doc(db, paths.teachers(schoolId), teacherId), {
    ...rest,
    code: code ? code : deleteField(),
    title: title ? title : deleteField(),
    nameSi: nameSi ? nameSi : deleteField(),
    phone: phone ? phone : deleteField(),
    email: email ? email : deleteField(),
    minPerWeek: minPerWeek === undefined ? deleteField() : minPerWeek,
  });
}

export function checkTransfer(schoolId: string, teacherId: string, toTeacherId: string | null): Promise<TransferTeacherRes> {
  return call('transferTeacher', { schoolId, teacherId, toTeacherId, moveIds: false, dryRun: true });
}

export async function transferTeacher(schoolId: string, teacherId: string, toTeacherId: string | null, moveIds: boolean, checked: string): Promise<void> {
  await call('transferTeacher', { schoolId, teacherId, toTeacherId, moveIds, checked });
}

export function checkStaffIdMoves(schoolId: string): Promise<MoveStaffIdsUpRes> {
  return call('moveStaffIdsUp', { schoolId, dryRun: true });
}

export async function moveStaffIdsUp(schoolId: string, checked: string): Promise<void> {
  await call('moveStaffIdsUp', { schoolId, checked });
}
