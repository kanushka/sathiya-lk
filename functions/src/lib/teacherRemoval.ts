// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { paths } from '@sathiya/core';
import { FieldValue, type DocumentSnapshot, type QuerySnapshot, type Transaction } from 'firebase-admin/firestore';
import { auth, db } from './admin';
import { fail } from './guards';

const refs = (sid: string, id: string) => ({
  teacher: db.doc(`${paths.teachers(sid)}/${id}`),
  linked: db.collection(paths.members(sid)).where('teacherId', '==', id),
});

const accountsOf = (teacher: DocumentSnapshot, linked: QuerySnapshot): string[] => {
  const uid = teacher.get('uid') as string | undefined;
  return [...new Set([...linked.docs.map((m) => m.id), ...(uid ? [uid] : [])])];
};

// Call before the removal: if the commit or claim sync then fails, the accounts must sign in again, where claimInvites repairs claims.
export async function revokeTeacherSessions(sid: string, id: string): Promise<void> {
  const { teacher, linked } = refs(sid, id);
  const accounts = accountsOf(...(await Promise.all([teacher.get(), linked.get()])));
  await Promise.all(accounts.map((u) => auth.revokeRefreshTokens(u)));
}

// Does every read now and returns the writes, so a caller can finish its own reads first. The writes return the accounts to sync.
export async function readTeacherRemoval(tx: Transaction, sid: string, id: string): Promise<() => string[]> {
  const ref = refs(sid, id);
  const [teacher, linked, requests, links] = await Promise.all([
    tx.get(ref.teacher),
    tx.get(ref.linked),
    tx.get(db.collection(paths.joinRequests(sid)).where('teacherId', '==', id)),
    tx.get(db.collection(paths.teacherLinks()).where('sid', '==', sid).where('teacherId', '==', id)),
  ]);
  if (!teacher.exists) fail('not-found', 'invalid', 'Unknown teacher');
  const members = await Promise.all(accountsOf(teacher, linked).map((u) => tx.get(db.doc(`${paths.members(sid)}/${u}`))));
  return () => {
    tx.delete(ref.teacher);
    for (const d of [...requests.docs, ...links.docs]) tx.delete(d.ref);
    const existing = members.filter((m) => m.exists);
    // An admin member is never removed: it only loses the link to this teacher. A teacher-only member is removed.
    for (const m of existing) {
      if (m.get('role') === 'admin') {
        if (m.get('teacherId') === id) tx.update(m.ref, { teacherId: FieldValue.delete() });
      } else tx.delete(m.ref);
    }
    return existing.map((m) => m.id);
  };
}
