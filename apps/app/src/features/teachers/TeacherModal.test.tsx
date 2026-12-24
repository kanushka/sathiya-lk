// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { Teacher } from '@sathiya/core';
import { ctx } from '@sathiya/core/fixtures';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithSchool } from '../../test/renderWithSchool';
import * as api from './api';
import { TeacherModal } from './TeacherModal';

vi.mock('./api');

beforeEach(() => {
  vi.resetAllMocks();
});

const nimal: Teacher = {
  id: 't-nimal',
  staffId: 'SCC070',
  name: 'Nimal Silva',
  isPrimary: false,
  subjectIds: [],
  grades: [6],
  maxPerDay: 7,
};
const nadee: Teacher = { ...nimal, id: 't-nadee', staffId: 'SCC071', name: 'Nadee Samarasinghe' };

const withTeachers = (extra: Teacher[]) => ({ ...ctx, teachers: [...ctx.teachers, ...extra] });

function open(teacher?: Teacher, extra: Teacher[] = []) {
  return renderWithSchool(<TeacherModal {...(teacher ? { teacher } : {})} onClose={() => undefined} />, { ctx: withTeachers(extra) });
}

const save = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Save teacher' }));

describe('teacher short code', () => {
  it('fills the code from the English name until edited', async () => {
    const user = userEvent.setup();
    open();
    const code = screen.getByLabelText('Short code');
    await user.type(screen.getByLabelText('Name in English'), 'K. E. R. M. Perera');
    expect(code).toHaveValue('KERMP');
    await user.clear(code);
    await user.type(code, 'krm');
    expect(code).toHaveValue('KRM');
    await user.type(screen.getByLabelText('Name in English'), ' Jr');
    expect(code).toHaveValue('KRM');
  });

  it('does not auto-fill when opened with a saved code', async () => {
    const user = userEvent.setup();
    open({ ...nimal, code: 'AGP', name: 'A. G. Perera' });
    await user.type(screen.getByLabelText('Name in English'), ' Jr');
    expect(screen.getByLabelText('Short code')).toHaveValue('AGP');
  });

  it('shows the derived code when opening a teacher with none saved', () => {
    open(nimal);
    expect(screen.getByLabelText('Short code')).toHaveValue('NS');
  });

  it('blocks save on a new duplicate code', async () => {
    const user = userEvent.setup();
    vi.mocked(api.createTeacher).mockResolvedValue({ teacherId: 'tNew' });
    open(undefined, [nimal]);
    await user.type(screen.getByLabelText('Name in English'), 'Nuwan Samaraweera');
    await user.clear(screen.getByLabelText('Short code'));
    await user.type(screen.getByLabelText('Short code'), 'ns');
    await save(user);
    expect(await screen.findByText('Code already used by Nimal Silva')).toBeInTheDocument();
    expect(api.createTeacher).not.toHaveBeenCalled();
  });

  it('does not call the new teacher a duplicate when they reach the list before the save ends', async () => {
    const user = userEvent.setup();
    vi.mocked(api.createTeacher).mockReturnValue(new Promise(() => undefined));
    const { rerenderWithSchool } = open();
    const staffId = screen.getByLabelText<HTMLInputElement>(/^Staff ID/).value;
    await user.type(screen.getByLabelText('Name in English'), 'Nimal Silva');
    await save(user);
    expect(api.createTeacher).toHaveBeenCalled();
    rerenderWithSchool({ ctx: withTeachers([{ ...nimal, staffId }]) });
    expect(screen.queryByText(/already/i)).not.toBeInTheDocument();
  });

  it('does not block editing an old teacher whose derived code already clashes', async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateTeacher).mockResolvedValue(undefined);
    open(nimal, [nadee]);
    await user.type(screen.getByLabelText('Phone (optional)'), '0771234567');
    await save(user);
    await waitFor(() => expect(api.updateTeacher).toHaveBeenCalled());
  });

  it('does not block an old teacher whose derived code clashes after the code is cleared', async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateTeacher).mockResolvedValue(undefined);
    open(nimal, [nadee]);
    await user.clear(screen.getByLabelText('Short code'));
    await user.type(screen.getByLabelText('Phone (optional)'), '0771234567');
    await save(user);
    await waitFor(() => expect(api.updateTeacher).toHaveBeenCalled());
  });

  it('does not save the derived code for an old teacher with none saved', async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateTeacher).mockResolvedValue(undefined);
    open(nimal);
    await user.type(screen.getByLabelText('Phone (optional)'), '0771234567');
    await save(user);
    await waitFor(() => expect(api.updateTeacher).toHaveBeenCalled());
    expect(vi.mocked(api.updateTeacher).mock.calls[0]![2]).not.toHaveProperty('code');
  });

  it('saves a code the user typed for an old teacher with none saved', async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateTeacher).mockResolvedValue(undefined);
    open(nimal);
    await user.clear(screen.getByLabelText('Short code'));
    await user.type(screen.getByLabelText('Short code'), 'sil');
    await save(user);
    await waitFor(() => expect(api.updateTeacher).toHaveBeenCalled());
    expect(vi.mocked(api.updateTeacher).mock.calls[0]![2]).toMatchObject({ code: 'SIL' });
  });

  it('blocks an old teacher once the code is changed to a taken one', async () => {
    const user = userEvent.setup();
    open({ ...nimal, code: 'NIM' }, [{ ...nadee, code: 'NAD' }]);
    await user.clear(screen.getByLabelText('Short code'));
    await user.type(screen.getByLabelText('Short code'), 'NAD');
    await save(user);
    expect(await screen.findByText('Code already used by Nadee Samarasinghe')).toBeInTheDocument();
    expect(api.updateTeacher).not.toHaveBeenCalled();
  });

  it('requires a code when none can be derived', async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByLabelText('Name in Sinhala'), 'නිමල්');
    await save(user);
    expect(await screen.findByText('Add a short code')).toBeInTheDocument();
    expect(api.createTeacher).not.toHaveBeenCalled();
  });

  it('rejects a code that is not 1 to 8 letters', async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByLabelText('Name in English'), 'Nimal Silva');
    await user.clear(screen.getByLabelText('Short code'));
    await user.type(screen.getByLabelText('Short code'), 'N1');
    await save(user);
    expect(await screen.findByText('Use 1 to 8 letters')).toBeInTheDocument();
    expect(api.createTeacher).not.toHaveBeenCalled();
  });

  it('sends the code when creating', async () => {
    const user = userEvent.setup();
    vi.mocked(api.createTeacher).mockResolvedValue({ teacherId: 'tNew' });
    open();
    await user.type(screen.getByLabelText('Name in English'), 'Kamal Perera');
    await save(user);
    await waitFor(() => expect(api.createTeacher).toHaveBeenCalled());
    expect(api.createTeacher).toHaveBeenCalledWith('siripura', expect.objectContaining({ code: 'KP' }));
  });

  it('omits the code when it is cleared on a teacher who can derive one', async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateTeacher).mockResolvedValue(undefined);
    open({ ...nimal, code: 'NIM' });
    await user.clear(screen.getByLabelText('Short code'));
    await save(user);
    await waitFor(() => expect(api.updateTeacher).toHaveBeenCalled());
    expect(vi.mocked(api.updateTeacher).mock.calls[0]![2]).not.toHaveProperty('code');
  });

  it('shows the code hint', () => {
    open();
    expect(within(screen.getByRole('dialog')).getByText('Used in the zonal office export')).toBeInTheDocument();
  });
});
