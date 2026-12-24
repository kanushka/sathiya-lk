// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { normalizeTeacher, paths, type Entry, type SchoolContext, type TeacherSnapshot } from '@sathiya/core';
import type { Transaction } from 'firebase-admin/firestore';
import { db } from './admin';

async function list<T>(path: string, tx?: Transaction): Promise<T[]> {
  const ref = db.collection(path);
  const snap = await (tx ? tx.get(ref) : ref.get());
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as T);
}

export async function loadContext(sid: string, tx?: Transaction): Promise<SchoolContext> {
  const schoolRef = db.doc(paths.school(sid));
  const [school, teachers, subjects, templates, grades, classes] = await Promise.all([
    tx ? tx.get(schoolRef) : schoolRef.get(),
    list<SchoolContext['teachers'][number]>(paths.teachers(sid), tx),
    list<SchoolContext['subjects'][number]>(paths.subjects(sid), tx),
    list<SchoolContext['templates'][number]>(paths.templates(sid), tx),
    list<SchoolContext['grades'][number]>(paths.grades(sid), tx),
    list<SchoolContext['classes'][number]>(paths.classes(sid), tx),
  ]);
  if (!school.exists) throw new Error(`School ${sid} not found`);
  return { school: { ...(school.data() as SchoolContext['school']), id: sid }, teachers: teachers.map(normalizeTeacher), subjects, templates, grades, classes };
}

export const loadEntries = (sid: string, yid: string, tx?: Transaction): Promise<Entry[]> => list<Entry>(paths.entries(sid, yid), tx);

export async function loadTeacherSnapshots(sid: string, yid: string): Promise<Map<string, TeacherSnapshot>> {
  const snap = await db.collection(paths.publishedTeachers(sid, yid)).get();
  return new Map(snap.docs.map((d) => [d.id, d.data() as TeacherSnapshot]));
}
