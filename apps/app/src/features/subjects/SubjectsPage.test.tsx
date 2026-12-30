// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { ctx, entries } from '@sathiya/core/fixtures';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { call } from '../../lib/callable';
import { installMatchMedia } from '../../test/matchMedia';
import { renderWithSchool } from '../../test/renderWithSchool';
import { rowAction } from '../../test/rowAction';
import * as api from './api';
import { SubjectsPage } from './SubjectsPage';

vi.mock('./api');
vi.mock('../../lib/callable', async (orig) => ({ ...(await orig<typeof import('../../lib/callable')>()), call: vi.fn() }));

const flags = vi.hoisted(() => ({ readOnly: false }));
vi.mock('../../ui/AdminLayout', async (orig) => ({ ...(await orig<typeof import('../../ui/AdminLayout')>()), useReadOnly: () => flags.readOnly }));

beforeEach(() => {
  vi.resetAllMocks();
  flags.readOnly = false;
});

const render = () => renderWithSchool(<SubjectsPage />, { ctx, entries });

describe('subjects page', () => {
  it('header actions end with the primary + Add subject', () => {
    render();
    expect(within(screen.getByTestId('page-header')).getAllByRole('button').map((b) => b.textContent)).toEqual(['Load standard Sri Lankan list', 'Import', '+ Add subject']);
  });

  it('search filters by English, Sinhala or short name and shows a no-match state', async () => {
    const user = userEvent.setup();
    render();
    const box = screen.getByRole('searchbox', { name: 'Search subjects' });
    await user.type(box, 'buddh');
    expect(screen.getByDisplayValue('Buddhism')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Music')).not.toBeInTheDocument();
    await user.clear(box);
    await user.type(box, 'සංගීත');
    expect(screen.getByDisplayValue('Music')).toBeInTheDocument();
    await user.clear(box);
    await user.type(box, 'zzz');
    expect(screen.getByText('No subjects match your search')).toBeInTheDocument();
  });

  it('add requires an English or a Sinhala name', async () => {
    const user = userEvent.setup();
    render();
    await user.click(screen.getByRole('button', { name: '+ Add subject' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Add subject' }));
    expect(within(dialog).getByText('Enter the name in English or Sinhala (or both).')).toBeInTheDocument();
    expect(api.addSubject).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText('Name in English'), 'Agriculture');
    await user.click(within(dialog).getByRole('button', { name: 'Add subject' }));
    expect(api.addSubject).toHaveBeenCalledWith('siripura', {
      nameEn: 'Agriculture',
      nameSi: '',
      short: 'Agri',
      color: '#E2EEE0',
    });
  });

  it('save shows the loading state while pending, then closes', async () => {
    let resolve!: () => void;
    vi.mocked(api.addSubject).mockReturnValue(new Promise<void>((r) => { resolve = r; }));
    const user = userEvent.setup();
    render();
    await user.click(screen.getByRole('button', { name: '+ Add subject' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name in English'), 'Agriculture');
    await user.click(within(dialog).getByRole('button', { name: 'Add subject' }));
    const saving = await within(dialog).findByRole('button', { name: 'Saving…' });
    expect(saving).toHaveAttribute('aria-busy', 'true');
    expect(saving).toBeDisabled();
    resolve();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('does not call the new subject taken when it reaches the list before the save ends', async () => {
    let resolve!: () => void;
    vi.mocked(api.addSubject).mockReturnValue(new Promise<void>((r) => { resolve = r; }));
    const user = userEvent.setup();
    const { rerenderWithSchool } = render();
    await user.click(screen.getByRole('button', { name: '+ Add subject' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name in English'), 'Agriculture');
    await user.click(within(dialog).getByRole('button', { name: 'Add subject' }));
    const added = { id: 's-new', nameEn: 'Agriculture', nameSi: '', short: 'Agri', color: '#E2EEE0' };
    rerenderWithSchool({ ctx: { ...ctx, subjects: [...ctx.subjects, added] } });
    expect(screen.getAllByDisplayValue('Agriculture')).toHaveLength(2);
    expect(within(dialog).queryAllByRole('alert')).toEqual([]);
    expect(within(dialog).queryByText(/already/i)).not.toBeInTheDocument();
    resolve();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('suggests a unique short name from the English name until the user edits it', async () => {
    const user = userEvent.setup();
    render();
    await user.click(screen.getByRole('button', { name: '+ Add subject' }));
    const dialog = screen.getByRole('dialog');
    const short = within(dialog).getByLabelText('Short name');
    await user.type(within(dialog).getByLabelText('Name in English'), 'Information & Communication Technology');
    expect(short).toHaveValue('ICT');
    await user.clear(within(dialog).getByLabelText('Name in English'));
    await user.type(within(dialog).getByLabelText('Name in English'), 'English Literature');
    expect(short).toHaveValue('ELit');
    await user.clear(short);
    await user.type(short, 'EngLit');
    await user.type(within(dialog).getByLabelText('Name in English'), ' A');
    expect(short).toHaveValue('EngLit');
  });

  it('makes the suggestion unique and flags a short name that already exists', async () => {
    const user = userEvent.setup();
    render();
    await user.click(screen.getByRole('button', { name: '+ Add subject' }));
    const dialog = screen.getByRole('dialog');
    const short = within(dialog).getByLabelText('Short name');
    await user.type(within(dialog).getByLabelText('Name in English'), 'Bud');
    expect(short).toHaveValue('Bud2');
    await user.clear(short);
    await user.type(short, 'maths');
    expect(within(dialog).getByText('Another subject already uses this short name')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Add subject' }));
    expect(api.addSubject).not.toHaveBeenCalled();
  });

  it('rejects an English or Sinhala name that another subject already has', async () => {
    const user = userEvent.setup();
    render();
    await user.click(screen.getByRole('button', { name: '+ Add subject' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name in English'), '  mathematics ');
    expect(within(dialog).getByText('mathematics already exists')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Add subject' }));
    expect(api.addSubject).not.toHaveBeenCalled();
    await user.clear(within(dialog).getByLabelText('Name in English'));
    await user.type(within(dialog).getByLabelText('Name in English'), 'Agriculture');
    await user.type(within(dialog).getByLabelText('Name in Sinhala'), 'ගණිතය');
    expect(within(dialog).getByText('ගණිතය already exists')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Add subject' }));
    expect(api.addSubject).not.toHaveBeenCalled();
  });

  it('inline edit refuses a name that another subject already has', async () => {
    const user = userEvent.setup();
    render();
    const en = screen.getByLabelText('English name of Sinhala');
    await user.clear(en);
    await user.type(en, 'mathematics{Enter}');
    expect(await screen.findByText('mathematics already exists')).toBeInTheDocument();
    expect(api.updateSubject).not.toHaveBeenCalled();
    expect(en).toHaveValue('Sinhala');
  });

  it('load standard skips subjects already present and reports the count', async () => {
    const user = userEvent.setup();
    vi.mocked(api.fetchDefaultSubjects).mockResolvedValue([
      { nameEn: ' mathematics ', short: 'Maths', color: '#D4ECEA' },
      { nameEn: 'Agriculture', short: 'Agri', color: '#E2EEE0' },
      { nameEn: 'Drama', short: 'Drama', color: '#EBDDF2' },
    ]);
    render();
    await user.click(screen.getByRole('button', { name: 'Load standard Sri Lankan list' }));
    expect(await screen.findByText('2 subjects added')).toBeInTheDocument();
    expect(api.addSubjects).toHaveBeenCalledWith('siripura', [
      { nameEn: 'Agriculture', short: 'Agri', color: '#E2EEE0' },
      { nameEn: 'Drama', short: 'Drama', color: '#EBDDF2' },
    ]);
  });

  it('edits a subject, including its colour, from the row menu', async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateSubject).mockResolvedValue(undefined);
    render();
    const maths = ctx.subjects.find((s) => s.nameEn === 'Mathematics')!;
    await rowAction(user, screen.getByLabelText('English name of Mathematics').closest('tr')!, 'Edit');
    const dialog = screen.getByRole('dialog', { name: 'Edit subject' });
    expect(within(dialog).getByLabelText('Name in English')).toHaveValue('Mathematics');
    const swatch = within(within(dialog).getByRole('group', { name: 'Colour' })).getAllByRole('button', { pressed: false })[0]!;
    await user.click(swatch);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateSubject).toHaveBeenCalledWith('siripura', maths.id, expect.objectContaining({ nameEn: 'Mathematics', short: maths.short })));
    expect(vi.mocked(api.updateSubject).mock.calls[0]![2].color).not.toBe(maths.color);
  });

  it('refuses to delete a subject that is in use and shows the count', async () => {
    const user = userEvent.setup();
    vi.mocked(call).mockResolvedValue({ deleted: false, usedIn: 12 });
    render();
    const row = screen.getByLabelText('English name of Mathematics').closest('tr')!;
    await rowAction(user, row, 'Delete');
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Used in 12 periods');
    expect(within(dialog).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('names each place a subject is still used when the server returns a breakdown', async () => {
    const user = userEvent.setup();
    vi.mocked(call).mockResolvedValue({ deleted: false, usedIn: 2, uses: { gradePlans: 1, activities: 1 } });
    render();
    const row = screen.getByLabelText('English name of Mathematics').closest('tr')!;
    await rowAction(user, row, 'Delete');
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Still in use. Clear these first:');
    expect(within(dialog).getByText('Grades: subject plan of 1 grade')).toBeInTheDocument();
    expect(within(dialog).getByText('Period templates: 1 activity row')).toBeInTheDocument();
    expect(within(dialog).queryByText(/Timetable/)).not.toBeInTheDocument();
  });

  it('shows the classes that use each subject and opens them by grade', async () => {
    const user = userEvent.setup();
    render();
    const cell = screen.getByRole('button', { name: 'Show classes for Science' });
    expect(cell).toHaveTextContent('6A6B6C');
    expect(cell).toHaveTextContent(/3 classes · (\d+ periods?|Not placed yet)/);
    await user.click(cell);
    const dialog = screen.getByRole('dialog', { name: 'Science' });
    expect(dialog).toHaveTextContent('3 classes in 1 grade.');
    expect(within(dialog).getByRole('heading', { name: /Grade 6/ })).toBeInTheDocument();
    expect(within(dialog).getAllByText('Grade plan · 5 periods a week')).toHaveLength(3);
    expect(within(dialog).getByRole('link', { name: 'Open the 6A timetable' })).toHaveAttribute('href', '/s/siripura/admin/timetable/class/c-6a');
  });

  it('names a group option and a class plan override as the source', async () => {
    const user = userEvent.setup();
    render();
    await user.click(screen.getByRole('button', { name: 'Show classes for Buddhism' }));
    const dialog = screen.getByRole('dialog', { name: 'Buddhism' });
    expect(within(dialog).getAllByText('Religion option · 3 periods a week').length).toBeGreaterThan(0);
    expect(within(dialog).getByText('Own class plan · 8 periods a week')).toBeInTheDocument();
  });

  it('says a subject is not in any class and offers no classes button', () => {
    const lone = { id: 's-lone', nameEn: 'Robotics', nameSi: '', short: 'Robo', color: '#E9E9E9' };
    renderWithSchool(<SubjectsPage />, { ctx: { ...ctx, subjects: [...ctx.subjects, lone] }, entries });
    const row = screen.getByLabelText('English name of Robotics').closest('tr')!;
    expect(within(row).getByText('Not in any class')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show classes for Robotics' })).not.toBeInTheDocument();
  });

  it('inline edit saves a changed short name and refuses to empty the only name', async () => {
    const user = userEvent.setup();
    render();
    const short = screen.getByLabelText('Short name of Mathematics');
    await user.clear(short);
    await user.type(short, 'Math{Enter}');
    expect(api.updateSubject).toHaveBeenCalledWith('siripura', 's-maths', expect.objectContaining({ nameEn: 'Mathematics', short: 'Math' }));

    vi.mocked(api.updateSubject).mockClear();
    const en = screen.getByLabelText('English name of Mathematics');
    await user.clear(en);
    await user.tab();
    expect(api.updateSubject).toHaveBeenCalledWith('siripura', 's-maths', expect.objectContaining({ nameEn: '', nameSi: 'ගණිතය' }));
  });

  it('read-only hides write controls and makes inline inputs readOnly', () => {
    flags.readOnly = true;
    render();
    for (const name of ['+ Add subject', 'Load standard Sri Lankan list', /^More actions for /]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(screen.getByLabelText('English name of Mathematics')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('Short name of Mathematics')).toHaveAttribute('readonly');
  });
});

describe('subject name order by school medium', () => {
  it('asks for the Sinhala name first when the school teaches in Sinhala', async () => {
    const user = userEvent.setup();
    renderWithSchool(<SubjectsPage />, { ctx: { ...ctx, school: { ...ctx.school, medium: ['si'] } }, entries });
    await user.click(screen.getByRole('button', { name: '+ Add subject' }));
    const langs = within(screen.getByRole('dialog')).getAllByRole('textbox').filter((el) => el.getAttribute('lang')).map((el) => el.getAttribute('lang'));
    expect(langs).toEqual(['si', 'en']);
  });

  it('keeps English first for a legacy school with no medium', async () => {
    const user = userEvent.setup();
    const { medium: _, ...school } = ctx.school;
    renderWithSchool(<SubjectsPage />, { ctx: { ...ctx, school }, entries });
    await user.click(screen.getByRole('button', { name: '+ Add subject' }));
    const langs = within(screen.getByRole('dialog')).getAllByRole('textbox').filter((el) => el.getAttribute('lang')).map((el) => el.getAttribute('lang'));
    expect(langs).toEqual(['en', 'si']);
  });
});

describe('subjects page on a phone', () => {
  let restore: () => void = () => undefined;
  beforeEach(() => {
    restore = installMatchMedia(390);
  });
  afterEach(() => restore());

  it('lists unused subjects first with Delete, then subjects in the timetable with their slot count', () => {
    render();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const unused = screen.getByRole('region', { name: /Not used yet/ });
    const used = screen.getByRole('region', { name: /In the timetable/ });
    expect(unused.compareDocumentPosition(used) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(unused).getByRole('button', { name: 'Delete Pali' })).toBeInTheDocument();
    expect(within(used).queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument();
    expect(within(used).getAllByText(/\d+ periods?$/).length).toBeGreaterThan(0);
  });

  it('keeps Load standard list and Import as buttons below the title row', () => {
    render();
    expect(within(screen.getByTestId('page-header')).getAllByRole('button').map((b) => b.textContent)).toEqual(['+ Add subject']);
    expect(screen.getByRole('button', { name: 'Load standard Sri Lankan list' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import' })).toBeInTheDocument();
  });

  it('tapping a subject opens an edit dialog that saves the change', async () => {
    const user = userEvent.setup();
    render();
    await user.click(screen.getByRole('button', { name: 'Edit Art' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit subject' });
    const en = within(dialog).getByLabelText('Name in English');
    expect(en).toHaveValue('Art');
    await user.clear(en);
    await user.type(en, 'Art & Craft');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateSubject).toHaveBeenCalledWith(ctx.school.id, 's-art', expect.objectContaining({ nameEn: 'Art & Craft' })));
    expect(api.addSubject).not.toHaveBeenCalled();
  });
});

describe('empty subjects', () => {
  it('keeps the standard list button and shows one add button', () => {
    renderWithSchool(<SubjectsPage />, { ctx: { ...ctx, subjects: [] }, entries: [] });
    expect(screen.getAllByRole('button', { name: '+ Add subject' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Load standard Sri Lankan list' })).toHaveLength(1);
    expect(screen.queryByText(/Short name is what fits/)).not.toBeInTheDocument();
  });
});
