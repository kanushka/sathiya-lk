// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { createHash } from 'node:crypto';
import { fail } from './guards';

/** Identifies what the admin was shown, so a save can tell when the data changed after the check. */
export const fingerprint = (state: unknown): string => createHash('sha256').update(JSON.stringify(state)).digest('hex');

export function assertChecked(sent: unknown, now: string): void {
  if (sent !== now) fail('failed-precondition', 'stale', 'The data changed since it was checked; check again');
}
