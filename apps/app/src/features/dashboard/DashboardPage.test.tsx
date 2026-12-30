// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { C, ctx, entries, entry, mahasen, S, T } from '@sathiya/core/fixtures';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { call } from '../../lib/callable';
import { installMatchMedia } from '../../test/matchMedia';
import { renderWithSchool } from '../../test/renderWithSchool';
import * as api from './api';
import { DashboardPage } from './DashboardPage';

const flags = vi.hoisted(() => ({ readOnly: false }));

vi.mock('../../lib/callable', async (orig) => ({ ...(await orig<typeof import('../../lib/callable')>()), call: vi.fn() }));
vi.mock('../../ui/AdminLayout', async (orig) => ({ ...(await orig<typeof import('../../ui/AdminLayout')>()), useReadOnly: () => flags.readOnly }));
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), createYear: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  flags.readOnly = false;
});

function setup() {
  renderWithSchool(<DashboardPage />, { ctx, entries });
  return userEvent.setup();
}

describe('dashboard page', () => {
  it('shows stats from the fixtures', () => {
    setup();
    const stat = (label: string) => screen.getByText(label).closest('div')!;
    expect(within(stat('Classes complete')).getByText('0 / 5')).toBeInTheDocument();
    expect(within(stat('Empty periods')).getByText('145')).toBeInTheDocument();
    expect(within(stat('Clashes')).getByText('0')).toBeInTheDocument();
    expect(within(stat('Over daily limit')).getByText('0')).toBeInTheDocument();
  });

  it('greets the admin by name in Colombo time', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-23T03:00:00Z'));
    try {
      renderWithSchool(<DashboardPage />, { ctx, entries, user: { displayName: 'Mrs. Jayasinghe' } });
      expect(screen.getByText('Good morning, Mrs. Jayasinghe')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('hides the greeting in the read-only super view', () => {
    flags.readOnly = true;
    renderWithSchool(<DashboardPage />, { ctx, entries, user: { displayName: 'Super' } });
    expect(screen.queryByText(/^Good (morning|afternoon|evening)/)).not.toBeInTheDocument();
  });

  it('links class chips to the class timetable', () => {
    setup();
    expect(screen.getByRole('link', { name: /^6B/ })).toHaveAttribute('href', '/s/siripura/admin/timetable/class?c=c-6b');
  });

  it('renders translated attention items with links', async () => {
    const over = Array.from({ length: 8 }, (_, i) => entry(`o${i}`, 0, i + 1, [C.c6a], [[S.sinhala, T.kumara]]));
    renderWithSchool(<DashboardPage />, { ctx, entries: [...entries, ...over] });
    const card = screen.getByRole('heading', { name: 'Needs attention' }).closest('details')!;
    await userEvent.setup().click(screen.getByRole('heading', { name: 'Needs attention' }));
    expect(card).toHaveAttribute('open');
    const limit = within(card).getByRole('link', { name: /Mr\. S\. Kumara/ });
    expect(limit).toHaveAttribute('href', '/s/siripura/admin/timetable/teacher?t=t-kumara');
    expect(within(limit).getByText('Mon 8. Daily limit is 7')).toBeInTheDocument();
    const target = screen.getByRole('link', { name: /6A Sinhala 8 \/ 5/ });
    expect(target).toHaveAttribute('href', '/s/siripura/admin/timetable/class?c=c-6a');
    expect(within(target).getByText('3 too many periods')).toBeInTheDocument();
  });

  it('publishes through the callable after confirming', async () => {
    vi.mocked(call).mockResolvedValue({ classes: 5, teachers: 19 });
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Publish to teachers' }));
    expect(call).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish anyway' }));
    expect(call).toHaveBeenCalledWith('publishYear', { schoolId: 'siripura', yearId: 'y-2026' });
    expect(await screen.findByText(/5 classes.*19 teachers/)).toBeInTheDocument();
  });

  it('summarises open problems in the publish dialog and relabels the confirm button', async () => {
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Publish to teachers' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('5 problems need attention:')).toBeInTheDocument();
    expect(within(dialog).getByText('5 classes not complete')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
  });

  it('keeps the modal usable when publish fails', async () => {
    vi.mocked(call).mockRejectedValue(new Error('boom'));
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Publish to teachers' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish anyway' }));
    expect(await screen.findByText('Could not publish. Try again.')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish anyway' })).toBeEnabled();
  });

  it('creates a draft year from the label', async () => {
    vi.mocked(api.createYear).mockResolvedValue('y-2027');
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'New year' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Create year' })).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Year label'), ' 2027 ');
    await user.click(within(dialog).getByRole('button', { name: 'Create year' }));
    expect(api.createYear).toHaveBeenCalledWith('siripura', '2027');
  });

  it('rejects a malformed or duplicate year label', async () => {
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'New year' }));
    const dialog = screen.getByRole('dialog');
    const create = within(dialog).getByRole('button', { name: 'Create year' });
    await user.type(within(dialog).getByLabelText('Year label'), 'abc');
    expect(within(dialog).getByText('Enter a 4-digit year, for example 2027')).toBeInTheDocument();
    expect(create).toBeDisabled();
    await user.clear(within(dialog).getByLabelText('Year label'));
    await user.type(within(dialog).getByLabelText('Year label'), '2026');
    expect(within(dialog).getByText('2026 already exists')).toBeInTheDocument();
    expect(create).toBeDisabled();
    await user.clear(within(dialog).getByLabelText('Year label'));
    await user.type(within(dialog).getByLabelText('Year label'), '2027');
    expect(create).toBeEnabled();
    expect(api.createYear).not.toHaveBeenCalled();
  });

  it('hides write actions when read-only', () => {
    flags.readOnly = true;
    setup();
    expect(screen.queryByRole('button', { name: 'New year' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish to teachers' })).not.toBeInTheDocument();
    expect(screen.getByText('Classes complete')).toBeInTheDocument();
  });

  it('shows time-grade chips in minutes under a unit-neutral legend', () => {
    const cls = mahasen.ctx.classes[0]!;
    const es = [entry('m1', 0, 1, [cls.id], [[mahasen.S.maths, 'mh-t-1a']])];
    renderWithSchool(<DashboardPage />, { ctx: mahasen.ctx, entries: es });
    expect(screen.getByRole('link', { name: /^1A/ })).toHaveTextContent('1h 50m/17h 30m');
    expect(screen.getByText('placed / needed')).toBeInTheDocument();
  });
});

describe('dashboard while the school is pending review', () => {
  it('disables Publish with the approval note', async () => {
    const user = userEvent.setup();
    renderWithSchool(<DashboardPage />, { ctx: { ...ctx, school: { ...ctx.school, status: 'pending' } }, entries });
    const publish = screen.getByRole('button', { name: 'Publish to teachers' });
    expect(publish).toBeDisabled();
    expect(publish).toHaveAccessibleDescription('Available after Sathiya approves your school.');
    await user.click(publish);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('disables Export to Excel with the same approval note', async () => {
    const user = userEvent.setup();
    renderWithSchool(<DashboardPage />, { ctx: { ...ctx, school: { ...ctx.school, status: 'pending' } }, entries });
    const exportButton = screen.getByRole('button', { name: 'Export to Excel' });
    expect(exportButton).toBeDisabled();
    expect(exportButton).toHaveAccessibleDescription('Available after Sathiya approves your school.');
    await user.click(exportButton);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens the export dialog for an active school', async () => {
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Export to Excel' }));
    expect(screen.getByRole('dialog', { name: 'Export to Excel' })).toBeInTheDocument();
  });

  it('keeps Publish enabled for an active school', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Publish to teachers' })).toBeEnabled();
    expect(screen.queryByText('Available after Sathiya approves your school.')).not.toBeInTheDocument();
  });
});

describe('dashboard on a phone', () => {
  let restore: () => void = () => undefined;
  beforeEach(() => {
    restore = installMatchMedia(390);
  });
  afterEach(() => restore());

  it('shows a short Publish label, the stats without sub-lines and New year beside the year', () => {
    renderWithSchool(<DashboardPage />, { ctx, entries });
    const publish = screen.getByRole('button', { name: 'Publish to teachers' });
    expect(publish).toHaveTextContent(/^Publish$/);
    expect(screen.getByRole('button', { name: 'New year' }).parentElement).toBe(screen.getByRole('combobox', { name: /year/i }).closest('div.flex'));
    expect(screen.getByText('Classes complete')).toBeInTheDocument();
    expect(screen.getByText('Classes complete').closest('.grid')).toHaveClass('grid-cols-2');
  });
});

describe('no year yet', () => {
  it('does not say there are no years while they load', () => {
    renderWithSchool(<DashboardPage />, { ctx, entries: [], years: [], loading: true });
    expect(screen.queryByText('No timetable year yet')).not.toBeInTheDocument();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
  });

  it('shows one primary New year button and a plain title', () => {
    renderWithSchool(<DashboardPage />, { ctx, entries: [], years: [] });
    const buttons = screen.getAllByRole('button', { name: 'New year' });
    expect(buttons).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Dashboard');
    expect(screen.getAllByText('No timetable year yet')).toHaveLength(1);
  });
});
