// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { createI18n } from '@sathiya/i18n';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../lib/callable';
import { accountActionError } from './accountErrors';

const i18n = createI18n('en');
const t = i18n.t.bind(i18n);
const msg = (key: string) => i18n.t(key);

describe('accountActionError', () => {
  it('explains an account already linked to another teacher', () => {
    const err = new ApiError('already-linked', 'x', { reason: 'account' });
    expect(accountActionError(err, t)).toBe(msg('teachers:page.accountLinked'));
  });

  it('explains a teacher that already has an account', () => {
    expect(accountActionError(new ApiError('already-linked', 'x'), t)).toBe(msg('teachers:page.alreadyLinked'));
  });

  it.each([
    ['too-many-schools', 'teachers:page.tooManySchools'],
    ['rate-limited', 'teachers:page.rateLimited'],
    ['school-disabled', 'shell:suspended.writeBlocked'],
    ['school-pending', 'shell:review.locked'],
    ['busy', 'teachers:page.actionFailed'],
  ] as const)('maps %s', (code, key) => {
    expect(accountActionError(new ApiError(code, 'x'), t)).toBe(msg(key));
  });

  it('falls back for unknown errors', () => {
    expect(accountActionError(new Error('boom'), t)).toBe(msg('teachers:page.actionFailed'));
  });
});
