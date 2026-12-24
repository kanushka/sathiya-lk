// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { SchoolContext, TransferTeacherRes } from '@sathiya/core';
import { C, ctx, S, T } from '@sathiya/core/fixtures';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/callable';
import { installMatchMedia } from '../../test/matchMedia';
import { pickOption } from '../../test/pickOption';
import { renderWithSchool, type RenderWithSchoolOptions } from '../../test/renderWithSchool';
import * as api from './api';
import { TeachersPage } from './TeachersPage';

vi.mock('./api');
vi.mock('./useJoinRequests', () => ({ useJoinRequests: () => ({ data: [], loading: false }) }));
vi.mock('./useJoinLink', () => ({ useJoinLink: () => ({ data: undefined, loading: false }) }));
const flags = vi.hoisted(() => ({ readOnly: false }));
vi.mock('../../ui/AdminLayout', async (orig) => ({ ...(await orig<typeof import('../../ui/AdminLayout')>()), useReadOnly: () => flags.readOnly }));

const summary = { lessons: 30, moved: 0, busy: [], overLimit: [], subjectIds: [], grades: [] };
const moves = [
  { teacherId: T.rizan, from: 'SCC031', to: 'SCC030' },
  { teacherId: T.herath, from: 'SCC033', to: 'SCC032' },
  { teacherId: T.mSilva, from: 'SCC036', to: 'SCC035' },
  { teacherId: T.kumara, from: 'SCC038', to: 'SCC037' },
];
const plan = (over: Partial<TransferTeacherRes> = {}): TransferTeacherRes => ({
  years: [{ yearId: 'y-2026', label: '2026', ...summary }],
  classes: [{ classId: C.c6b, teacherId: null }],
  staffIds: moves,
  checked: 'first',
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  flags.readOnly = false;
  vi.mocked(api.checkTransfer).mockResolvedValue(plan());
});

const row = (name: string) => screen.getByText(name).closest('tr')!;

async function open(options: Partial<RenderWithSchoolOptions> = {}, name = 'Mrs. N. Perera') {
  const user = userEvent.setup();
  renderWithSchool(<TeachersPage />, { ctx, ...options });
  await user.click(within(row(name)).getByRole('button', { name: 'Transferred' }));
  const dialog = screen.getByRole('dialog', { name: `${name} is leaving` });
  await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Remove teacher' })).toBeEnabled());
  return { user, dialog, remove: () => user.click(within(dialog).getByRole('button', { name: 'Remove teacher' })) };
}

describe('Transferred dialog', () => {
  it('asks who takes the lessons, with nobody chosen and the staff ID move ticked', async () => {
    const { dialog } = await open();
    expect(api.checkTransfer).toHaveBeenCalledWith('siripura', T.perera, null);
    expect(within(dialog).getByText('SCC024 · 30 lessons · class teacher of 6B')).toBeInTheDocument();
    expect(within(dialog).getByRole('group', { name: 'Who takes the 30 lessons and class 6B?' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: /Decide later/ })).toBeChecked();
    expect(within(dialog).getByText(/Relief cannot cover these lessons/)).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: /Move staff IDs up/ })).toBeChecked();
  });

  it('previews three staff ID changes and shows the rest on request', async () => {
    const { user, dialog } = await open();
    const list = within(dialog).getByRole('list', { name: 'Staff ID changes' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['SCC031 → SCC030Mr. A. Rizan', 'SCC033 → SCC032Mr. K. Herath', 'SCC036 → SCC035Rev. Fr. M. Silva']);
    await user.click(within(dialog).getByRole('button', { name: 'Show all 4' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
    await user.click(within(dialog).getByRole('checkbox', { name: /Move staff IDs up/ }));
    expect(within(dialog).queryByRole('list', { name: 'Staff ID changes' })).not.toBeInTheDocument();
  });

  it('removes the teacher with the choices made and says so', async () => {
    const { user, dialog, remove } = await open();
    await user.click(within(dialog).getByRole('checkbox', { name: /Move staff IDs up/ }));
    await remove();
    expect(api.transferTeacher).toHaveBeenCalledWith('siripura', T.perera, null, false, 'first');
    expect(await screen.findByText('Mrs. N. Perera removed')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('reminds the admin to publish again only when a timetable is published', async () => {
    const years = [{ id: 'y-2026', label: '2026', status: 'published' as const }];
    const { dialog, remove } = await open({ years, ctx: { ...ctx, school: { ...ctx.school, activeYearId: 'y-2026' } } });
    expect(within(dialog).getByText(/Publish again so everyone sees the change/)).toBeInTheDocument();
    await remove();
    expect(await screen.findByText('Mrs. N. Perera removed. Publish again so everyone sees the change.')).toBeInTheDocument();
  });

  it('hands over to another teacher after checking them', async () => {
    const { user, dialog, remove } = await open();
    vi.mocked(api.checkTransfer).mockResolvedValue(plan({ years: [{ yearId: 'y-2026', label: '2026', ...summary, moved: 30 }], classes: [{ classId: C.c6b, teacherId: T.kumara }], checked: 'second' }));
    await user.click(within(dialog).getByRole('radio', { name: /Another teacher/ }));
    await pickOption(user, within(dialog).getByRole('button', { name: /^Teacher who takes the lessons/ }), /S. Kumara · SCC038/);
    expect(await within(dialog).findByText('Mr. S. Kumara gets 30 lessons and becomes class teacher of 6B.')).toBeInTheDocument();
    expect(api.checkTransfer).toHaveBeenLastCalledWith('siripura', T.perera, T.kumara);
    await remove();
    expect(api.transferTeacher).toHaveBeenCalledWith('siripura', T.perera, T.kumara, true, 'second');
  });

  it('waits for a new check after going back to an earlier choice', async () => {
    const { user, dialog } = await open();
    vi.mocked(api.checkTransfer).mockReturnValue(new Promise(() => undefined));
    await user.click(within(dialog).getByRole('radio', { name: /Another teacher/ }));
    await pickOption(user, within(dialog).getByRole('button', { name: /^Teacher who takes the lessons/ }), /S. Kumara/);
    await user.click(within(dialog).getByRole('radio', { name: /Decide later/ }));
    expect(within(dialog).getByRole('button', { name: 'Remove teacher' })).toBeDisabled();
  });

  it('says that an admin keeps admin access', async () => {
    const { dialog } = await open();
    expect(within(dialog).getByText(/A teacher who is also an admin stays an admin\./)).toBeInTheDocument();
  });

  it('does not remove anyone until a teacher is picked', async () => {
    const { user, dialog, remove } = await open();
    await user.click(within(dialog).getByRole('radio', { name: /Another teacher/ }));
    await remove();
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Pick a teacher');
    expect(api.transferTeacher).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: /^Teacher who takes the lessons/ }));
    expect(screen.queryByRole('option', { name: /N. Perera/ })).not.toBeInTheDocument();
  });

  it('warns about busy lessons, limits, subjects, grades and a class that stays empty', async () => {
    const { user, dialog } = await open();
    vi.mocked(api.checkTransfer).mockResolvedValue(
      plan({
        years: [
          {
            yearId: 'y-2026', label: '2026', lessons: 30, moved: 28,
            busy: [{ day: 0, period: 3, classIds: [C.c6a], subjectId: S.maths }, { day: 3, period: 5, classIds: [C.c6b], subjectId: S.science }],
            overLimit: [{ day: 1, load: 8, max: 7 }], subjectIds: [S.maths, S.science], grades: [12],
          },
        ],
      }),
    );
    await user.click(within(dialog).getByRole('radio', { name: /Another teacher/ }));
    await pickOption(user, within(dialog).getByRole('button', { name: /^Teacher who takes the lessons/ }), /P. Bandara/);
    expect(await within(dialog).findByText('Mr. P. Bandara gets 28 lessons.')).toBeInTheDocument();
    for (const text of [
      '2 lessons stay without a teacher. Mr. P. Bandara is busy then:',
      'Monday, period 3 · 6A Mathematics',
      'Thursday, period 5 · 6B Science',
      'Mr. P. Bandara goes over the daily limit on Tuesday: 8 periods, limit 7.',
      'Mr. P. Bandara does not teach Mathematics or Science.',
      'Mr. P. Bandara does not teach grade 12.',
      '6B is left without a class teacher. Mr. P. Bandara already has 6A.',
    ]) expect(within(dialog).getByText(text)).toBeInTheDocument();
  });

  it('names the year when two timetables change', async () => {
    const { user, dialog } = await open();
    vi.mocked(api.checkTransfer).mockResolvedValue(
      plan({ years: [{ yearId: 'y-2027', label: '2027', ...summary, moved: 30 }, { yearId: 'y-2026', label: '2026', ...summary, lessons: 5, moved: 4, busy: [{ day: 0, period: 3, classIds: [C.c6a], subjectId: S.maths }] }], classes: [] }),
    );
    await user.click(within(dialog).getByRole('radio', { name: /Another teacher/ }));
    await pickOption(user, within(dialog).getByRole('button', { name: /^Teacher who takes the lessons/ }), /S. Kumara/);
    expect(await within(dialog).findByText('2027: Mr. S. Kumara gets 30 lessons.')).toBeInTheDocument();
    expect(within(dialog).getByText('2026: Mr. S. Kumara gets 4 lessons.')).toBeInTheDocument();
    expect(within(dialog).getByText('2026: 1 lesson stays without a teacher. Mr. S. Kumara is busy then:')).toBeInTheDocument();
  });

  it('skips the questions that do not apply', async () => {
    vi.mocked(api.checkTransfer).mockResolvedValue(plan({ years: [{ yearId: 'y-2026', label: '2026', ...summary, lessons: 0 }], classes: [], staffIds: null }));
    const { dialog } = await open({}, 'Mr. A. Rizan');
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(dialog).getByText('SCC031')).toBeInTheDocument();
  });

  it('checks again when the data changed, and keeps the dialog open', async () => {
    const { dialog, remove } = await open();
    vi.mocked(api.transferTeacher).mockRejectedValueOnce(new ApiError('stale', 'changed'));
    vi.mocked(api.checkTransfer).mockResolvedValue(plan({ checked: 'again' }));
    await remove();
    expect(await within(dialog).findByText('The teachers or lessons have changed. Check the details and try again.')).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Remove teacher' })).toBeEnabled());
    await remove();
    expect(api.transferTeacher).toHaveBeenLastCalledWith('siripura', T.perera, null, true, 'again');
  });

  it('says when an auto-fill is being saved', async () => {
    const { dialog, remove } = await open();
    vi.mocked(api.transferTeacher).mockRejectedValueOnce(new ApiError('busy', 'busy'));
    await remove();
    expect(await within(dialog).findByText('Someone else is saving to this timetable. Try again in a moment.')).toBeInTheDocument();
  });

  it('cannot remove when the check fails', async () => {
    const user = userEvent.setup();
    vi.mocked(api.checkTransfer).mockRejectedValue(new ApiError('school-disabled', 'x'));
    renderWithSchool(<TeachersPage />, { ctx });
    await user.click(within(row('Mrs. N. Perera')).getByRole('button', { name: 'Transferred' }));
    expect(await screen.findByText("This school is suspended, so changes can't be saved.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove teacher' })).toBeDisabled();
  });

  it('warns admins removing their own record and signs them out', async () => {
    const signOut = vi.fn(async () => undefined);
    const own: SchoolContext = { ...ctx, teachers: ctx.teachers.map((t) => (t.id === T.perera ? { ...t, uid: 'test-user' } : t)) };
    const { dialog, remove } = await open({ ctx: own, signOut });
    expect(within(dialog).getByText(/This is your own record/)).toBeInTheDocument();
    await remove();
    await waitFor(() => expect(signOut).toHaveBeenCalled());
  });

  it('is reached from a blocked delete', async () => {
    const user = userEvent.setup();
    renderWithSchool(<TeachersPage />, { ctx });
    await user.click(within(row('Mrs. N. Perera')).getByRole('button', { name: 'Delete' }));
    const blocked = screen.getByRole('dialog', { name: 'Delete Mrs. N. Perera?' });
    expect(within(blocked).getByText('If this teacher is leaving the school, use Transferred.')).toBeInTheDocument();
    await user.click(within(blocked).getByRole('button', { name: 'Transferred' }));
    expect(screen.getByRole('dialog', { name: 'Mrs. N. Perera is leaving' })).toBeInTheDocument();
  });

  it('is in the edit form menu on a phone', async () => {
    const restore = installMatchMedia(390);
    const user = userEvent.setup();
    renderWithSchool(<TeachersPage />, { ctx });
    await user.click(screen.getByRole('button', { name: 'Edit Mrs. N. Perera' }));
    await user.click(screen.getByRole('button', { name: 'More actions for this teacher' }));
    await user.click(screen.getByRole('menuitem', { name: 'Transferred' }));
    expect(screen.getByRole('dialog', { name: 'Mrs. N. Perera is leaving' })).toBeInTheDocument();
    restore();
  });
});

const numbered = (...ids: string[]): SchoolContext => ({ ...ctx, teachers: ctx.teachers.slice(0, ids.length).map((t, i) => ({ ...t, staffId: ids[i]! })) });

describe('Move staff IDs up on the Teachers page', () => {
  const change = [{ teacherId: ctx.teachers[1]!.id, from: 'SCC003', to: 'SCC002' }];

  it('lists the unused IDs, previews the changes and moves them', async () => {
    const user = userEvent.setup();
    vi.mocked(api.checkStaffIdMoves).mockResolvedValue({ staffIds: change, checked: 'ids' });
    renderWithSchool(<TeachersPage />, { ctx: numbered('SCC001', 'SCC003') });
    expect(screen.getByText('1 unused staff ID')).toBeInTheDocument();
    expect(screen.getByText('SCC002')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Move staff IDs up' }));
    const dialog = screen.getByRole('dialog', { name: 'Move staff IDs up' });
    expect(await within(dialog).findByRole('listitem')).toHaveTextContent('SCC003 → SCC002');
    await user.click(within(dialog).getByRole('button', { name: 'Move 1 ID' }));
    expect(api.moveStaffIdsUp).toHaveBeenCalledWith('siripura', 'ids');
    expect(await screen.findByText('Staff IDs moved up')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shortens a long list of unused IDs', () => {
    renderWithSchool(<TeachersPage />, { ctx: numbered('SCC013') });
    expect(screen.getByText('12 unused staff IDs')).toBeInTheDocument();
    expect(screen.getByText(/SCC001, .*SCC008 and 4 more$/)).toBeInTheDocument();
  });

  it('is hidden when there are no gaps and for a read-only admin', () => {
    const { unmount } = renderWithSchool(<TeachersPage />, { ctx: numbered('SCC001', 'SCC002') });
    expect(screen.queryByRole('button', { name: 'Move staff IDs up' })).not.toBeInTheDocument();
    unmount();
    flags.readOnly = true;
    renderWithSchool(<TeachersPage />, { ctx: numbered('SCC003') });
    expect(screen.queryByRole('button', { name: 'Move staff IDs up' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Transferred' })).not.toBeInTheDocument();
  });
});
