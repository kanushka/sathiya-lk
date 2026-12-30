// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { paths, type ClassTeacherChange, type Grade, type PlanItem, type SchoolClass, type SetClassTeachersRes, type SetClassTemplateRes } from '@sathiya/core';
import { addDoc, collection, deleteField, doc, runTransaction, updateDoc, writeBatch } from 'firebase/firestore';
import { call } from '../../lib/callable';
import { db } from '../../lib/firebase';

const timing = (p: PlanItem) => ({
  ...(p.unit === 'minutes' ? { unit: 'minutes' as const } : {}),
  ...(p.unit === 'minutes' && p.perDay !== undefined ? { perDay: p.perDay } : {}),
});

export function cleanPlan(plan: PlanItem[]): PlanItem[] {
  return plan.map((p) => {
    if (p.kind === 'subject') return { kind: 'subject', subjectId: p.subjectId, perWeek: p.perWeek, ...timing(p) };
    const nameSi = p.nameSi?.trim();
    return {
      kind: 'group',
      key: p.key,
      nameEn: p.nameEn.trim(),
      ...(nameSi ? { nameSi } : {}),
      optionSubjectIds: [...p.optionSubjectIds],
      perWeek: p.perWeek,
      ...timing(p),
    };
  });
}

export type GradeStaffing = NonNullable<Grade['staffing']>;

export function cleanStaffing(staffing: GradeStaffing): GradeStaffing {
  return staffing.mode === 'classTeacherPlusSpecialists'
    ? { mode: staffing.mode, specialistSubjectIds: [...(staffing.specialistSubjectIds ?? [])] }
    : { mode: staffing.mode };
}

export async function addGrade(schoolId: string, number: number): Promise<void> {
  const grade: Omit<Grade, 'id'> = { number, plan: [] };
  await addDoc(collection(db, paths.grades(schoolId)), grade);
}

export async function saveGradePlan(schoolId: string, gradeId: string, plan: PlanItem[]): Promise<void> {
  await updateDoc(doc(db, paths.grades(schoolId), gradeId), { plan: cleanPlan(plan) });
}

export function applySuggestedPlan(schoolId: string, gradeId: string, plan: PlanItem[]): Promise<boolean> {
  return runTransaction(db, async (tx) => {
    const ref = doc(db, paths.grades(schoolId), gradeId);
    const stored = (await tx.get(ref)).data() as Partial<Grade> | undefined;
    if (!stored || (stored.plan ?? []).length > 0) return false;
    tx.update(ref, { plan: cleanPlan(plan) });
    return true;
  });
}

export async function copyGradePlan(schoolId: string, plan: PlanItem[], gradeIds: string[]): Promise<void> {
  const batch = writeBatch(db);
  const clean = cleanPlan(plan);
  for (const id of gradeIds) batch.update(doc(db, paths.grades(schoolId), id), { plan: clean });
  await batch.commit();
}

export async function saveGradeStaffing(schoolId: string, gradeId: string, staffing: GradeStaffing): Promise<void> {
  await updateDoc(doc(db, paths.grades(schoolId), gradeId), { staffing: cleanStaffing(staffing) });
}

export type NewClass = Pick<SchoolClass, 'gradeId' | 'name' | 'templateId' | 'classTeacherId'>;

export async function addClass(schoolId: string, cls: NewClass): Promise<void> {
  const { classTeacherId, ...rest } = cls;
  await addDoc(collection(db, paths.classes(schoolId)), { ...rest, ...(classTeacherId ? { classTeacherId } : {}) });
}

export function setClassTeachers(schoolId: string, changes: ClassTeacherChange[], dryRun = false): Promise<SetClassTeachersRes> {
  return call('setClassTeachers', { schoolId, changes, ...(dryRun ? { dryRun } : {}) });
}

export function checkClassTemplate(schoolId: string, classIds: string[], templateId: string): Promise<SetClassTemplateRes> {
  return call('setClassTemplate', { schoolId, classIds, templateId, dryRun: true });
}

export function setClassTemplate(schoolId: string, classIds: string[], templateId: string, checked: string): Promise<SetClassTemplateRes> {
  return call('setClassTemplate', { schoolId, classIds, templateId, checked });
}

export async function setPlanOverride(schoolId: string, classId: string, plan: PlanItem[] | null): Promise<void> {
  await updateDoc(doc(db, paths.classes(schoolId), classId), { planOverride: plan === null ? deleteField() : cleanPlan(plan) });
}
