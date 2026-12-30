// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { buildSnapshots, type ReliefDay, type SchoolContext, type Year } from '@sathiya/core';
import { C, ctx, entries, entry, S, T } from '@sathiya/core/fixtures';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithSchool } from '../../test/renderWithSchool';
import { DashboardPage } from './DashboardPage';
import type { useLiveDashboard } from './useLiveDashboard';

type Live = ReturnType<typeof useLiveDashboard>;
const live = vi.hoisted(() => ({ value: null as unknown as Live }));
vi.mock('./useLiveDashboard', () => ({ useLiveDashboard: () => live.value }));

const published: Year = { id: 'y-pub', label: '2026', status: 'published', publishedAt: Date.UTC(2026, 11, 2) };
const liveCtx: SchoolContext = { ...ctx, school: { ...ctx.school, activeYearId: published.id }, teachers: ctx.teachers.map((t, i) => (i < 3 ? { ...t, uid: `u${i}` } : t)) };

const reliefDay: ReliefDay = {
  date: '2026-12-18',
  day: 4,
  leaves: [{ teacherId: T.perera, type: 'full', entryIds: [] }],
  reliefs: [
    { entryId: 'a', absentTeacherId: T.perera, day: 4, period: 2, start: '08:20', end: '09:00', classIds: [C.c6b], subjectId: S.maths, reliefTeacherId: T.bandara },
    { entryId: 'b', absentTeacherId: T.perera, day: 4, period: 5, start: '10:40', end: '11:20', classIds: [C.c6a], subjectId: S.maths, reliefTeacherId: null },
  ],
  names: { [T.perera]: { en: 'Mrs. Perera' }, [T.bandara]: { en: 'Mr. Bandara' } },
  updatedAt: 0,
  updatedBy: 'u',
};

beforeEach(() => {
  live.value = {
    today: { date: '2026-12-18', day: 4 },
    reliefDay,
    reliefStats: { counts: { [T.bandara]: 14, [T.perera]: 3 } },
    published: buildSnapshots(liveCtx, entries, published).classes,
    publishedFailed: false,
    requests: 2,
    joinToken: 'tok',
  };
});

describe('dashboard by phase', () => {
  it('shows subjects left and teacher load for a draft year', () => {
    renderWithSchool(<DashboardPage />, { ctx, entries });
    expect(screen.getByRole('heading', { name: 'Subjects left to place' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Teacher load' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Show teachers' })).toBeInTheDocument();
    const attention = screen.getByRole('heading', { name: 'Needs attention' }).closest('summary')!;
    expect(within(attention).getByText(/2 join requests/)).toBeVisible();
    expect(screen.queryByRole('heading', { name: /^Today/ })).not.toBeInTheDocument();
  });

  it('shows today, staff, relief and changes for the published year', () => {
    const changed = entries.filter((e) => e.id !== 'e-6a-0-1').concat(entry('e-6a-0-1', 1, 1, [C.c6a], [[S.maths, T.bandara]]));
    renderWithSchool(<DashboardPage />, { ctx: liveCtx, entries: changed, years: [published] });

    expect(screen.queryByRole('heading', { name: 'Classes' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: "Today's relief" })).toHaveAttribute('href', '/s/siripura/admin/relief');

    const stat = (label: string) => screen.getByText(label).closest('a')!;
    expect(within(stat('Absent today')).getByText('1')).toBeInTheDocument();
    expect(within(stat('Relief periods')).getByText('1 / 2')).toBeInTheDocument();
    expect(within(stat('Teachers joined')).getByText(`3 / ${liveCtx.teachers.length}`)).toBeInTheDocument();

    const today = screen.getByRole('heading', { name: /^Today/ }).closest('section')!;
    expect(within(today).getByText('Mrs. Perera')).toBeInTheDocument();
    expect(within(today).getByRole('link', { name: /P2 · 6B\s*Mr\. Bandara/ })).toBeInTheDocument();
    expect(within(today).getByRole('link', { name: /P5 · 6A\s*Open/ })).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'Copy invite link' })).toBeInTheDocument();

    const changes = screen.getByRole('heading', { name: 'Changes not published' }).closest('section')!;
    expect(within(changes).getByRole('link', { name: /6A\s*2 periods changed/ })).toHaveAttribute('href', '/s/siripura/admin/timetable/class?c=c-6a');
    expect(within(changes).getByRole('button', { name: 'Publish changes' })).toBeInTheDocument();
  });

  it('collapses what needs attention for the published year behind a summary', async () => {
    renderWithSchool(<DashboardPage />, { ctx: liveCtx, entries: [...entries, entry('e-6a-4-20', 4, 20, [C.c6a], [[S.maths, T.bandara]])], years: [published] });
    const heading = screen.getByRole('heading', { name: 'Needs attention' });
    const attention = heading.closest('details')!;
    expect(attention).not.toHaveAttribute('open');
    expect(within(heading.closest('summary')!).getByText('1 lesson outside the period template')).toBeVisible();
    expect(within(attention).getByText(/6A Friday P20/)).not.toBeVisible();
    await userEvent.setup().click(heading);
    expect(attention).toHaveAttribute('open');
    expect(within(attention).getByRole('link', { name: /6A Friday P20 is outside the period template/ })).toBeInTheDocument();
  });

  it('says nothing needs attention on a draft with no problems', () => {
    live.value = { ...live.value, requests: 0 };
    renderWithSchool(<DashboardPage />, { ctx: { ...ctx, teachers: [] }, entries: [] });
    expect(screen.getByText('Nothing needs attention.')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Needs attention' }).closest('details')).toBeNull();
  });

  it('hides the attention list for the published year when nothing needs attention', () => {
    renderWithSchool(<DashboardPage />, { ctx: liveCtx, entries, years: [published] });
    expect(screen.queryByRole('heading', { name: 'Needs attention' })).not.toBeInTheDocument();
  });

  it('says teachers see the latest timetable when nothing changed', () => {
    renderWithSchool(<DashboardPage />, { ctx: liveCtx, entries, years: [published] });
    expect(screen.getByText('Teachers see the latest timetable.')).toBeInTheDocument();
  });
});
