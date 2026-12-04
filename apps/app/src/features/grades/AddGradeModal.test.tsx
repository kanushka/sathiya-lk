// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithI18n } from '../../test/render';
import { pickOption } from '../../test/pickOption';
import { AddGradeModal } from './AddGradeModal';

function setup(onAdd = vi.fn().mockResolvedValue(undefined)) {
  const onClose = vi.fn();
  renderWithI18n(<AddGradeModal choices={[6, 7, 8]} onAdd={onAdd} onClose={onClose} />);
  return { onAdd, onClose, user: userEvent.setup() };
}

describe('AddGradeModal', () => {
  it('adds the first choice by default, then closes', async () => {
    const { onAdd, onClose, user } = setup();
    expect(screen.getByRole('dialog', { name: 'Add grade' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add grade' }));
    expect(onAdd).toHaveBeenCalledWith(6);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('adds the grade the user picks', async () => {
    const { onAdd, user } = setup();
    await pickOption(user, screen.getByRole('combobox'), 'Grade 8');
    await user.click(screen.getByRole('button', { name: 'Add grade' }));
    expect(onAdd).toHaveBeenCalledWith(8);
  });

  it('disables the buttons and adds only once while saving', async () => {
    let finish!: () => void;
    const onAdd = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const { onClose, user } = setup(onAdd);
    await user.click(screen.getByRole('button', { name: 'Add grade' }));
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await user.keyboard('{Enter}');
    expect(onAdd).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    finish();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it('closes without adding on Cancel', async () => {
    const { onAdd, onClose, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onAdd).not.toHaveBeenCalled();
  });
});
