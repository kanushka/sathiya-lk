// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { STANDARD_SUBJECTS, type Lang, type PlanItem, type Subject } from '@sathiya/core';
import { ctx } from '@sathiya/core/fixtures';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { pickOption } from '../../test/pickOption';
import { renderWithSchool } from '../../test/renderWithSchool';
import { SuggestPlanModal } from './SuggestPlanModal';

const all: Subject[] = STANDARD_SUBJECTS.map((s) => ({ ...s, id: s.short }));

function open({ n = 6, subjects = all, lang = 'en' as Lang } = {}) {
  const onUse = vi.fn<(plan: PlanItem[]) => Promise<boolean>>().mockResolvedValue(true);
  const onClose = vi.fn();
  renderWithSchool(
    <SuggestPlanModal grade={{ id: 'g', number: n, plan: [] }} yearLabel="2027" subjects={subjects} capacity={{ min: 40, max: 40 }} onUse={onUse} onClose={onClose} />,
    { ctx, lang },
  );
  return { user: userEvent.setup(), onUse, onClose };
}

const use = () => screen.getByRole('button', { name: 'Use these subjects' });
const amountOf = (plan: PlanItem[], id: string) => plan.find((p) => p.kind === 'subject' && p.subjectId === id)?.perWeek;

describe('SuggestPlanModal', () => {
  it('lists the subjects, the groups with their options and the total', () => {
    open();
    expect(screen.getByText('40 / 40')).toHaveClass('text-success');
    const items = within(screen.getByRole('list', { name: 'Subjects each week' })).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Sinhala 5');
    const aesthetic = screen.getByText('Aesthetic').closest('li')!;
    expect(aesthetic).toHaveTextContent('Group');
    expect(aesthetic).toHaveTextContent('Eastern Music, Western Music, Dancing, Drama & Theatre, Art');
  });

  it('names the group list and leaves out an empty subject list', () => {
    open({ subjects: all.filter((s) => s.nameEn === 'Art') });
    expect(within(screen.getByRole('list', { name: 'Subject groups' })).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByRole('list', { name: 'Subjects each week' })).not.toBeInTheDocument();
  });

  it('makes both selects 44 px on phones', () => {
    open();
    for (const name of [/^Main language/, /^Religion/]) expect(screen.getByRole('combobox', { name }).parentElement).toHaveClass('max-md:[&>button]:h-11');
  });

  it('keeps a picked religion when the main language changes', async () => {
    const { user } = open();
    await pickOption(user, screen.getByRole('combobox', { name: /^Religion/ }), 'Islam');
    await pickOption(user, screen.getByRole('combobox', { name: /^Main language/ }), 'Tamil');
    expect(screen.getByRole('combobox', { name: /^Religion/ })).toHaveTextContent('Islam');
  });

  it('swaps the languages and the default religion when the main language changes', async () => {
    const { user, onUse, onClose } = open();
    await pickOption(user, screen.getByRole('combobox', { name: /^Main language/ }), 'Tamil');
    expect(screen.getByRole('combobox', { name: /^Religion/ })).toHaveTextContent('Saivaneri');
    await user.click(use());
    const plan = onUse.mock.calls[0]![0];
    expect([amountOf(plan, 'Tam'), amountOf(plan, 'Sin'), amountOf(plan, 'Saiv')]).toEqual([5, 1, 2]);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('uses the chosen religion', async () => {
    const { user, onUse } = open();
    await pickOption(user, screen.getByRole('combobox', { name: /^Religion/ }), 'Islam');
    await user.click(use());
    const plan = onUse.mock.calls[0]![0];
    expect([amountOf(plan, 'Isl'), amountOf(plan, 'Bud')]).toEqual([2, undefined]);
  });

  it('leaves out and names a subject the school does not have', () => {
    open({ subjects: all.filter((s) => s.nameEn !== 'Technology for Life') });
    expect(screen.getByText('38 / 40')).toHaveClass('text-warning');
    expect(screen.getByText('Not in your subject list: Technology for Life.')).toBeInTheDocument();
  });

  it('shows time and asks nothing for primary grades', () => {
    open({ n: 3 });
    const total = screen.getByText('22h 30m');
    expect(total.parentElement).toHaveTextContent('22h 30m timed per week');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByText(/ \/ 40/)).not.toBeInTheDocument();
  });

  it('explains the streams and the free periods in Grade 12', () => {
    open({ n: 12 });
    expect(screen.getByText('Add the three stream subjects as groups, 10 periods each. 2 periods are left for the school to decide.')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('uses the existing Sinhala names', () => {
    open({ lang: 'si' });
    const name = (en: string) => STANDARD_SUBJECTS.find((s) => s.nameEn === en)!.nameSi;
    expect(screen.getByRole('combobox', { name: /^ප්‍රධාන භාෂාව/ })).toHaveTextContent(name('Sinhala'));
    expect(screen.getByRole('combobox', { name: /^ආගම/ })).toHaveTextContent(name('Buddhism'));
  });

  it.each(['Skip', 'Close'])('%s closes without saving', async (name) => {
    const { user, onUse, onClose } = open();
    await user.click(screen.getByRole('button', { name }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onUse).not.toHaveBeenCalled();
  });

  it('blocks a second save and Skip while saving, and stays open when it fails', async () => {
    const { user, onUse, onClose } = open();
    let finish: (ok: boolean) => void = () => undefined;
    onUse.mockReturnValue(new Promise((r) => (finish = r)));
    await user.dblClick(use());
    expect(onUse).toHaveBeenCalledOnce();
    expect(use()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeDisabled();
    finish(false);
    await vi.waitFor(() => expect(use()).toBeEnabled());
    expect(onClose).not.toHaveBeenCalled();
  });
});
