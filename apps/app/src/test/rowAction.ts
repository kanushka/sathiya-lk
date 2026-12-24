// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

export const openRowMenu = (user: UserEvent, row: HTMLElement) => user.click(within(row).getByRole('button', { name: /^More actions for / }));

export async function rowAction(user: UserEvent, row: HTMLElement, name: string) {
  await openRowMenu(user, row);
  await user.click(screen.getByRole('menuitem', { name }));
}
