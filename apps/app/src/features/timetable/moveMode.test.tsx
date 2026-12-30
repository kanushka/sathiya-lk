// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import type { Entry } from '@sathiya/core';
import { C, ctx, entry, S, T } from '@sathiya/core/fixtures';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/callable';
import { installMatchMedia } from '../../test/matchMedia';
import { renderWithSchool } from '../../test/renderWithSchool';
import { ClassViewPage } from './ClassViewPage';
import { TeacherViewPage } from './TeacherViewPage';
import { TimetableApiContext, type TimetableApi } from './useTimetable';

vi.mock('../../ui/AdminLayout', () => ({ useReadOnly: () => false }));

const maths = entry('maths', 0, 1, [C.c6a], [[S.maths, T.bandara]]);
const english = entry('english', 1, 5, [C.c6a], [[S.english, T.rizan]]);
const history = entry('history', 2, 3, [C.c6a], [[S.history, T.rSilva]]);
const joined = entry('joined', 3, 2, [C.c6a, C.c6b], [[S.health, T.kumara]]);
const elsewhere = entry('else', 0, 1, [C.c6b], [[S.history, T.rSilva]]);
const all = [maths, english, history, joined, elsewhere];

function setup(path: string, entries: Entry[] = all, context = ctx) {
  const api = {
    saveEntry: vi.fn<TimetableApi['saveEntry']>(async (r) => ({ entryId: r.entry.id ?? 'new' })),
    moveEntries: vi.fn<TimetableApi['moveEntries']>().mockResolvedValue({ ok: true }),
    deleteEntry: vi.fn(),
    applyAutoFill: vi.fn(),
  };
  renderWithSchool(
    <TimetableApiContext.Provider value={api}>
      <Routes>
        <Route path="/s/siripura/admin/timetable/class/:classId" element={<ClassViewPage />} />
        <Route path="/s/siripura/admin/timetable/teacher/:teacherId" element={<TeacherViewPage />} />
      </Routes>
    </TimetableApiContext.Provider>,
    { ctx: context, entries, route: `/s/siripura/admin/timetable/${path}` },
  );
  return api;
}

const slot = (day: string, n: number) => screen.getByRole('button', { name: new RegExp(`^${day}, period ${n},`) });
async function startMove(day: string, n: number) {
  await userEvent.click(slot(day, n));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Move' }));
  expect(screen.getByRole('region', { name: 'Move lesson' })).toBeInTheDocument();
}
const moveOf = (e: Entry, day: number, period: number) => ({ entryId: e.id, day, period, from: { day: e.day, period: e.period } });
const backOf = (e: Entry, day: number, period: number) => ({ entryId: e.id, day: e.day, period: e.period, from: { day, period } });

beforeEach(() => sessionStorage.clear());

describe('move in the class view', () => {
  it('moves a lesson to an empty period, then undoes it', async () => {
    const api = setup(`class/${C.c6a}`);
    await startMove('Monday', 1);
    expect(screen.getByRole('region', { name: 'Move lesson' })).toHaveTextContent('Mathematics · Mr. P. Bandara');
    expect(slot('Monday', 1)).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(slot('Friday', 4));
    expect(api.moveEntries).toHaveBeenLastCalledWith(expect.objectContaining({ moves: [moveOf(maths, 4, 4)] }));
    expect(screen.queryByRole('region', { name: 'Move lesson' })).not.toBeInTheDocument();
    expect(await screen.findByText('Mathematics moved to Friday, period 4.')).toHaveAttribute('role', 'status');
    expect(slot('Friday', 4)).toHaveAccessibleName(/Maths/);
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(api.moveEntries).toHaveBeenLastCalledWith(expect.objectContaining({ moves: [backOf(maths, 4, 4)] }));
    expect(await screen.findByText('Move undone.')).toBeInTheDocument();
    expect(slot('Monday', 1)).toHaveAccessibleName(/Maths/);
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('swaps two lessons in one call, then swaps them back', async () => {
    const api = setup(`class/${C.c6a}`);
    await startMove('Monday', 1);
    await userEvent.click(screen.getByRole('button', { name: /^Tuesday, period 5, .*swap with Mathematics$/ }));
    const there = [moveOf(maths, 1, 5), moveOf(english, 0, 1)];
    expect(api.moveEntries).toHaveBeenLastCalledWith(expect.objectContaining({ moves: there }));
    expect(api.saveEntry).not.toHaveBeenCalled();
    expect(await screen.findByText('Mathematics and English swapped.')).toBeInTheDocument();
    expect(slot('Tuesday', 5)).toHaveAccessibleName(/Maths/);
    expect(slot('Monday', 1)).toHaveAccessibleName(/English/);
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(api.moveEntries).toHaveBeenLastCalledWith(expect.objectContaining({ moves: [backOf(maths, 1, 5), backOf(english, 0, 1)] }));
  });

  it('says why a period cannot be used and does nothing when it is chosen', async () => {
    const api = setup(`class/${C.c6a}`);
    await startMove('Monday', 1);
    const busy = slot('Wednesday', 3);
    expect(busy).toHaveTextContent('Mr. R. Silva busy Mon P1');
    expect(slot('Thursday', 2)).toHaveTextContent('Shared with 6B');
    await userEvent.click(busy);
    expect(api.moveEntries).not.toHaveBeenCalled();
    expect(screen.getByRole('region', { name: 'Move lesson' })).toBeInTheDocument();
  });

  it('puts both lessons back when the swap fails', async () => {
    const api = setup(`class/${C.c6a}`);
    api.moveEntries.mockRejectedValue(new ApiError('busy', 'no'));
    await startMove('Monday', 1);
    await userEvent.click(slot('Tuesday', 5));
    await waitFor(() => expect(slot('Monday', 1)).toHaveAccessibleName(/Maths/));
    expect(slot('Tuesday', 5)).toHaveAccessibleName(/English/);
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('cancels with the button or Esc', async () => {
    const api = setup(`class/${C.c6a}`);
    await startMove('Monday', 1);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('region', { name: 'Move lesson' })).not.toBeInTheDocument();
    await startMove('Monday', 1);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Move lesson' })).not.toBeInTheDocument();
    expect(api.moveEntries).not.toHaveBeenCalled();
  });

  it('forgets a move that finishes after another one has started', async () => {
    const api = setup(`class/${C.c6a}`);
    let finish!: (r: { ok: true }) => void;
    api.moveEntries.mockReturnValueOnce(new Promise((r) => (finish = r)));
    await startMove('Monday', 1);
    await userEvent.click(slot('Friday', 4));
    await startMove('Tuesday', 5);
    await act(async () => finish({ ok: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect(screen.queryByText('Mathematics moved to Friday, period 4.')).not.toBeInTheDocument();
  });

  it('says when someone else has moved the lesson', async () => {
    const api = setup(`class/${C.c6a}`);
    api.moveEntries.mockRejectedValue(new ApiError('stale', 'moved'));
    await startMove('Monday', 1);
    await userEvent.click(slot('Friday', 4));
    expect(await screen.findByText('Someone else has moved this lesson. Check the timetable and try again.')).toBeInTheDocument();
  });

  it("names a group as the class's own plan does", async () => {
    const group = { kind: 'group' as const, key: 'aesthetic', nameEn: 'Arts choice', optionSubjectIds: [S.music], perWeek: 3 };
    const own = { ...ctx, classes: ctx.classes.map((c) => (c.id === C.c6a ? { ...c, planOverride: [group] } : c)) };
    setup(`class/${C.c6a}`, [entry('g', 0, 1, [C.c6a], [[S.music, T.fernando]], 'aesthetic')], own);
    await startMove('Monday', 1);
    expect(screen.getByRole('region', { name: 'Move lesson' })).toHaveTextContent('Arts choice');
  });

  it('moves a combined lesson from its own editor', async () => {
    const api = setup(`class/${C.c6a}`);
    await startMove('Thursday', 2);
    await userEvent.click(slot('Friday', 4));
    expect(api.moveEntries).toHaveBeenLastCalledWith(expect.objectContaining({ moves: [moveOf(joined, 4, 4)] }));
  });

  it('shows how many periods are open on each day on phones', async () => {
    const restore = installMatchMedia(390);
    setup(`class/${C.c6a}`);
    await userEvent.click(screen.getByRole('radio', { name: /^Monday/ }));
    await startMove('Monday', 1);
    expect(screen.getByRole('radio', { name: /^Friday/ })).toHaveTextContent('8 open');
    await userEvent.click(screen.getByRole('radio', { name: /^Friday/ }));
    await userEvent.click(slot('Friday', 4));
    expect(await screen.findByText('Mathematics moved to Friday, period 4.')).toBeInTheDocument();
    await startMove('Friday', 4);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(slot('Friday', 4)).toHaveFocus();
    restore();
  });
});

describe('move in the teacher view', () => {
  it('moves a lesson only where the class is free too', async () => {
    const api = setup(`teacher/${T.bandara}`);
    await startMove('Monday', 1);
    expect(screen.getByRole('region', { name: 'Move lesson' })).toHaveTextContent('Mathematics 6A');
    expect(slot('Tuesday', 5)).toHaveAttribute('aria-disabled', 'true');
    expect(slot('Tuesday', 5)).toHaveTextContent('English');
    await userEvent.click(slot('Friday', 4));
    expect(api.moveEntries).toHaveBeenLastCalledWith(expect.objectContaining({ moves: [moveOf(maths, 4, 4)] }));
    expect(await screen.findByText('Mathematics 6A moved to Friday, period 4.')).toBeInTheDocument();
  });

  it('names the class with no period to swap into', async () => {
    setup(`teacher/${T.bandara}`, [entry('a', 4, 8, [C.c6a], [[S.maths, T.bandara]]), entry('b', 1, 1, [C.c6c], [[S.maths, T.bandara]])]);
    await startMove('Friday', 8);
    expect(slot('Tuesday', 1)).toHaveTextContent('No 6C period Fri P8');
  });

  it("swaps the teacher's lessons in two classes", async () => {
    const api = setup(`teacher/${T.bandara}`, [maths, entry('b', 1, 5, [C.c6b], [[S.maths, T.bandara]])]);
    await startMove('Monday', 1);
    await userEvent.click(slot('Tuesday', 5));
    expect(api.moveEntries).toHaveBeenCalledOnce();
    expect(await screen.findByText('Mathematics 6A and Mathematics 6B swapped.')).toBeInTheDocument();
  });
});
