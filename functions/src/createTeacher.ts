// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { isValidStaffId, TEACHER_CODE_RE, TEACHER_TITLES, type CreateTeacherRes, type Teacher, type TeacherTitle } from '@sathiya/core';
import { onCall } from 'firebase-functions/v2/https';
import { callOpts } from './lib/callOptions';
import { bool, docIdList, email, int, intList, invalid, obj, optInt, optStr, requireSchoolAdmin, str, twoNames } from './lib/guards';
import { createTeacherRecord } from './lib/teacherRecord';

const optTitle = (v: unknown): TeacherTitle | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  if (!(TEACHER_TITLES as readonly unknown[]).includes(v)) invalid(`title must be one of ${TEACHER_TITLES.join(', ')}`);
  return v as TeacherTitle;
};

const optCode = (v: unknown): string | undefined => {
  const code = optStr(v, 'code', 8);
  if (code !== undefined && !TEACHER_CODE_RE.test(code)) invalid('code must be 1 to 8 capital letters');
  return code;
};

export const createTeacher = onCall(callOpts, async (req): Promise<CreateTeacherRes> => {
  const data = obj(req.data, 'request');
  const { sid, school } = await requireSchoolAdmin(req, data.schoolId);
  const t = obj(data.teacher, 'teacher');
  const staffId = str(t.staffId, 'staffId', 10);
  if (!isValidStaffId(school.staffPrefix, staffId)) invalid(`staffId must look like ${school.staffPrefix}001`);
  const names = twoNames(t.name, t.nameSi, 'name', 'nameSi');
  const maxPerDay = int(t.maxPerDay, 'maxPerDay', 1, 20);
  const minPerWeek = optInt(t.minPerWeek, 'minPerWeek', 0, maxPerDay * 5);
  const code = optCode(t.code);
  const teacher: Omit<Teacher, 'id' | 'uid' | 'lastLoginAt'> = {
    staffId,
    title: optTitle(t.title),
    name: names.en,
    ...(names.si !== undefined && { nameSi: names.si }),
    ...(code !== undefined && { code }),
    isPrimary: bool(t.isPrimary, 'isPrimary'),
    subjectIds: docIdList(t.subjectIds, 'subjectIds'),
    grades: intList(t.grades, 'grades', 1, 13),
    maxPerDay,
    ...(minPerWeek !== undefined && { minPerWeek }),
    phone: optStr(t.phone, 'phone', 30),
    email: t.email === undefined || t.email === null || t.email === '' ? undefined : email(t.email),
  };

  return { teacherId: await createTeacherRecord(sid, teacher) };
});
