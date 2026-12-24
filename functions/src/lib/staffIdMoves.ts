// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { paths, type JoinRequest, type StaffIdMove, type Teacher } from '@sathiya/core';
import type { Transaction } from 'firebase-admin/firestore';
import { db } from './admin';

export async function readTeachers(tx: Transaction, sid: string): Promise<Teacher[]> {
  return (await tx.get(db.collection(paths.teachers(sid)))).docs.map((d) => ({ ...(d.data() as Omit<Teacher, 'id'>), id: d.id }));
}

// Like readTeacherRemoval: reads now, returns the writes. Open join requests show the staff ID, so they follow it.
export async function readStaffIdMoves(tx: Transaction, sid: string, moves: StaffIdMove[]): Promise<() => void> {
  if (moves.length === 0) return () => undefined;
  const requests = await tx.get(db.collection(paths.joinRequests(sid)));
  const newId = new Map(moves.map((m) => [m.teacherId, m.to]));
  return () => {
    for (const m of moves) tx.update(db.doc(`${paths.teachers(sid)}/${m.teacherId}`), { staffId: m.to });
    for (const d of requests.docs) {
      const r = d.data() as JoinRequest;
      const staffId = newId.get(r.teacherId);
      if (staffId !== undefined && r.status !== 'rejected') tx.update(d.ref, { staffId });
    }
  };
}
