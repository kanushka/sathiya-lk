// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { changeClassTemplate, type ClassTemplateSummary, type Entry, type SchoolContext, type Year } from '@sathiya/core';
import { C, ctx, entry, G, S, T, TPL } from '@sathiya/core/fixtures';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/callable';
import { pickOption } from '../../test/pickOption';
import { renderWithSchool } from '../../test/renderWithSchool';
import * as api from './api';
import { GradesPage } from './GradesPage';

vi.mock('./api');
vi.mock('../../ui/AdminLayout', async (orig) => ({ ...(await orig<typeof import('../../ui/AdminLayout')>()), useReadOnly: () => false }));

const timed: SchoolContext = {
  ...ctx,
  grades: ctx.grades.map((g) => (g.id === G.g1 ? { ...g, plan: [{ kind: 'subject', subjectId: S.maths, perWeek: 25, unit: 'minutes' }] } : g)),
};

beforeEach(() => void vi.resetAllMocks());

async function choose(name: string, template: RegExp, entries: Entry[], opts: { ctx?: SchoolContext; years?: Year[]; extra?: Partial<ClassTemplateSummary> } = {}) {
  const c = opts.ctx ?? ctx;
  const answer = async (_sid: string, classIds: string[], templateId: string) => ({ ...changeClassTemplate({ ctx: c, entries, classIds, templateId }), ...opts.extra, checked: `seen ${classIds.join()}` });
  vi.mocked(api.checkClassTemplate).mockImplementation(answer);
  vi.mocked(api.setClassTemplate).mockImplementation(answer);
  const user = userEvent.setup();
  renderWithSchool(<GradesPage />, { ctx: c, entries, ...(opts.years ? { years: opts.years } : {}) });
  await user.click(screen.getByRole('button', { name: new RegExp(`^Grade ${parseInt(name)}\\b`) }));
  const card = screen.getByText(name).closest('[data-testid="class-card"]') as HTMLElement;
  await pickOption(user, within(card).getByRole('combobox', { name: /^Period template/ }), template);
  return user;
}
const saves = () => vi.mocked(api.setClassTemplate).mock.calls;

describe('changing a period template', () => {
  it('saves at once when the class has no lessons', async () => {
    await choose('1A', /School default/, []);
    await waitFor(() => expect(saves()).toEqual([['siripura', [C.c1a], TPL.default, `seen ${C.c1a}`]]));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows new times and totals before saving', async () => {
    const user = await choose('1A', /School default/, [entry('a', 0, 5, [C.c1a], [[S.maths, T.wickramasinghe]])], { ctx: timed });
    const dialog = await screen.findByRole('dialog', { name: 'Change the period template of 1A?' });
    expect(saves()).toEqual([]);
    expect(within(dialog).getByRole('row', { name: 'Mathematics 25 min 40 min 25 min' })).toBeInTheDocument();
    expect(within(dialog).getByRole('row', { name: 'P5 10:40–11:05 10:50–11:30' })).toBeInTheDocument();
    expect(within(dialog).getByText('1 subject will no longer match its weekly target.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Change template' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(saves()).toEqual([['siripura', [C.c1a], TPL.default, `seen ${C.c1a}`]]);
    expect(screen.getByText('Period template changed.')).toBeInTheDocument();
  });

  it('reminds to publish again when a timetable is published', async () => {
    const user = await choose('1A', /School default/, [entry('a', 0, 5, [C.c1a], [[S.maths, null]])], {
      ctx: { ...timed, school: { ...ctx.school, activeYearId: 'y1' } },
      years: [{ id: 'y1', label: '2027', status: 'published' }],
      extra: { olderPublished: '2026' },
    });
    expect(await screen.findByText(/^The published 2026 timetable also has lessons/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change template' }));
    expect(await screen.findByText('Period template changed. Publish again to update the published timetable.')).toBeInTheDocument();
  });

  it('blocks lessons that do not fit and clashes', async () => {
    await choose('6B', /Primary/, [entry('p8', 0, 8, [C.c6b], [[S.maths, null]]), entry('a', 0, 5, [C.c6a], [[S.maths, T.perera]]), entry('b', 0, 6, [C.c6b], [[S.maths, T.perera]])]);
    const dialog = await screen.findByRole('dialog', { name: '6B cannot use this template yet' });
    expect(within(dialog).getByText('6B · Monday P8 · Mathematics')).toBeInTheDocument();
    expect(within(dialog).getByText('Mrs. N. Perera · Monday · 6B P6 (11:05–11:30) · 6A P5 (10:50–11:30)')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Change template' })).not.toBeInTheDocument();
  });

  it('can change the whole grade, which clears a clash inside it', async () => {
    const user = await choose('6B', /Primary/, [entry('a', 0, 5, [C.c6a], [[S.maths, T.perera]]), entry('b', 0, 6, [C.c6b], [[S.maths, T.perera]])]);
    await user.click(await screen.findByRole('radio', { name: /^All Grade 6 classes/ }));
    await user.click(await screen.findByRole('button', { name: 'Change template' }));
    await waitFor(() => expect(saves()).toEqual([['siripura', [C.c6a, C.c6b, C.c6c], TPL.primary, `seen ${C.c6a},${C.c6b},${C.c6c}`]]));
  });

  it('checks the grade again each time it is chosen', async () => {
    const user = await choose('6B', /Primary/, [entry('b', 0, 6, [C.c6b], [[S.maths, T.perera]])]);
    const pickScope = async (name: RegExp) => user.click(await screen.findByRole('radio', { name }));
    await pickScope(/^All Grade 6 classes/);
    await pickScope(/^6B only/);
    await pickScope(/^All Grade 6 classes/);
    await waitFor(() => expect(vi.mocked(api.checkClassTemplate)).toHaveBeenCalledTimes(3));
  });

  it('takes along classes that share lessons', async () => {
    await choose('6A', /Short Friday/, [entry('ab', 0, 1, [C.c6a, C.c6b], [[S.maths, null]])]);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/share lessons, so they change together\.$/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument();
  });

  it('stays open and explains when the timetable changed meanwhile', async () => {
    const user = await choose('1A', /School default/, [entry('a', 0, 5, [C.c1a], [[S.maths, null]])]);
    const confirm = await screen.findByRole('button', { name: 'Change template' });
    vi.mocked(api.setClassTemplate).mockRejectedValueOnce(new ApiError('template-in-use', 'x'));
    await user.click(confirm);
    expect(await screen.findByText('The timetable has changed. Close this and choose the template again.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
