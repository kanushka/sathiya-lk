// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { STANDARD_SUBJECTS, type PeriodTemplate, type SchoolContext } from '@sathiya/core';
import { C, ctx, entries, G, mahasen, S, T } from '@sathiya/core/fixtures';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pickOption } from '../../test/pickOption';
import { ApiError, call } from '../../lib/callable';
import { installMatchMedia } from '../../test/matchMedia';
import { renderWithSchool } from '../../test/renderWithSchool';
import * as api from './api';
import { GradesPage } from './GradesPage';

const flags = vi.hoisted(() => ({ readOnly: false }));

vi.mock('./api');
vi.mock('../../lib/callable', async (orig) => ({ ...(await orig<typeof import('../../lib/callable')>()), call: vi.fn() }));
vi.mock('../../ui/AdminLayout', async (orig) => ({ ...(await orig<typeof import('../../ui/AdminLayout')>()), useReadOnly: () => flags.readOnly }));

beforeEach(() => {
  vi.resetAllMocks();
  flags.readOnly = false;
});

const grade6 = ctx.grades.find((g) => g.id === G.g6)!;

async function openGrade6() {
  const user = userEvent.setup();
  renderWithSchool(<GradesPage />, { ctx, entries });
  await user.click(screen.getByRole('button', { name: /^Grade 6\b/ }));
  return user;
}

const headerActions = () => within(screen.getByTestId('page-header')).getAllByRole('button').map((b) => b.textContent);

describe('grades page', () => {
  it('stacks the grade switcher above the settings on phones', async () => {
    await openGrade6();
    const nav = screen.getByRole('navigation', { name: 'Grades' });
    expect(nav).toHaveClass('flex', 'overflow-x-auto', 'md:block', 'md:w-[150px]');
    expect(nav.parentElement).toHaveClass('flex-col', 'md:flex-row');
    expect(screen.getByRole('button', { name: /^Grade 6\b/ })).toHaveAttribute('aria-current', 'page');
  });

  it('scrolls the selected grade into view on phones', async () => {
    const restore = installMatchMedia(375);
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo;
    try {
      await openGrade6();
      expect(scrollTo).toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  it('pads the grade switcher so focus rings are not clipped', async () => {
    await openGrade6();
    expect(screen.getByRole('navigation', { name: 'Grades' })).toHaveClass('pt-1.5', 'px-1.5', 'md:pt-0');
  });

  it('wraps plan rows so the per-week input fits on phones', async () => {
    await openGrade6();
    const input = screen.getAllByRole('spinbutton')[0]!;
    expect(input.closest('.border-b')).toHaveClass('flex-wrap');
  });

  it('grade 1 plan is measured against its classes\' Primary template', async () => {
    const user = userEvent.setup();
    renderWithSchool(<GradesPage />, { ctx, entries });
    await user.click(screen.getByRole('button', { name: /^Grade 1\b/ }));
    const total = screen.getByTestId('plan-total');
    expect(total).toHaveTextContent('30 / 30');
    expect(total).toHaveAttribute('data-fit', 'exact');
  });

  it('under-filled plan is not shown as complete', async () => {
    const user = userEvent.setup();
    const g1 = ctx.grades.find((g) => g.id === G.g1)!;
    const short = { ...ctx, grades: ctx.grades.map((g) => (g.id === G.g1 ? { ...g, plan: g1.plan.slice(1) } : g)) };
    renderWithSchool(<GradesPage />, { ctx: short, entries });
    await user.click(screen.getByRole('button', { name: /^Grade 1\b/ }));
    expect(screen.getByTestId('plan-total')).toHaveAttribute('data-fit', 'under');
  });

  it('grade 6 shows the range of its classes\' templates', async () => {
    await openGrade6();
    const total = screen.getByTestId('plan-total');
    expect(total).toHaveTextContent('40 / 39–40');
    expect(total).toHaveAttribute('data-fit', 'mixed');
  });

  it('a grade without classes uses the default template', async () => {
    const user = userEvent.setup();
    renderWithSchool(<GradesPage />, { ctx: { ...ctx, classes: ctx.classes.filter((c) => c.gradeId !== G.g1) }, entries });
    await user.click(screen.getByRole('button', { name: /^Grade 1\b/ }));
    expect(screen.getByTestId('plan-total')).toHaveTextContent('30 / 40');
  });

  it('a grade without classes prefers the template made for that grade', async () => {
    const user = userEvent.setup();
    const primary = ctx.templates.find((x) => x.id === ctx.classes.find((c) => c.gradeId === G.g1)!.templateId)!;
    const templates = ctx.templates.map((x) => (x.id === primary.id ? { ...x, grades: [1] } : x));
    renderWithSchool(<GradesPage />, { ctx: { ...ctx, templates, classes: ctx.classes.filter((c) => c.gradeId !== G.g1) }, entries });
    await user.click(screen.getByRole('button', { name: /^Grade 1\b/ }));
    expect(screen.getByTestId('plan-total')).toHaveTextContent('30 / 30');
  });

  it('group option remove and add', async () => {
    const user = await openGrade6();
    await user.click(screen.getByRole('button', { name: 'Remove Music from Aesthetic' }));
    const afterRemove = vi.mocked(api.saveGradePlan).mock.calls[0]![2];
    const aesthetic = afterRemove.find((p) => p.kind === 'group' && p.key === 'aesthetic');
    expect(aesthetic).toMatchObject({ optionSubjectIds: [S.dancing, S.art] });
    expect(vi.mocked(api.saveGradePlan).mock.calls[0]![1]).toBe(G.g6);

    await pickOption(user, screen.getByRole('combobox', { name: /^Add option to Aesthetic/ }), 'Pali');
    const afterAdd = vi.mocked(api.saveGradePlan).mock.calls[1]![2];
    expect(afterAdd.find((p) => p.kind === 'group' && p.key === 'aesthetic')).toMatchObject({
      optionSubjectIds: [S.music, S.dancing, S.art, S.pali],
    });
  });

  it('custom plan saved on class', async () => {
    const user = await openGrade6();
    const card = screen.getByText('6A').closest('[data-testid="class-card"]') as HTMLElement;
    await user.click(within(card).getByRole('button', { name: 'Custom plan' }));
    const dialog = screen.getByRole('dialog');
    const maths = within(dialog).getByLabelText('Periods per week for Mathematics');
    expect(maths).toHaveValue(6);
    await user.clear(maths);
    await user.type(maths, '5');
    await user.click(within(dialog).getByRole('button', { name: 'Save custom plan' }));
    const [sid, cid, plan] = vi.mocked(api.setPlanOverride).mock.calls[0]!;
    expect([sid, cid]).toEqual(['siripura', C.c6a]);
    expect(plan).toHaveLength(grade6.plan.length);
    expect(plan![0]).toMatchObject({ kind: 'subject', subjectId: S.maths, perWeek: 5 });
  });

  it('use grade plan clears the override', async () => {
    const user = userEvent.setup();
    renderWithSchool(<GradesPage />, { ctx, entries });
    await user.click(screen.getByRole('button', { name: /^Grade 12\b/ }));
    await user.click(screen.getByRole('button', { name: 'Custom plan' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Use grade plan' }));
    expect(api.setPlanOverride).toHaveBeenCalledWith('siripura', C.c12a, null);
  });

  it('add class names 6D', async () => {
    const user = await openGrade6();
    await user.click(screen.getByRole('button', { name: '+ Add class 6D' }));
    expect(api.addClass).toHaveBeenCalledWith('siripura', { gradeId: G.g6, name: '6D', templateId: 'tpl-short-friday' });
  });

  it('typing a per-week count writes once, on blur, and reverts when cleared', async () => {
    const user = await openGrade6();
    const maths = screen.getByLabelText('Periods per week for Mathematics');
    await user.clear(maths);
    await user.type(maths, '12');
    expect(api.saveGradePlan).not.toHaveBeenCalled();
    await user.tab();
    expect(api.saveGradePlan).toHaveBeenCalledTimes(1);
    const plan = vi.mocked(api.saveGradePlan).mock.calls[0]![2];
    expect(plan.find((p) => p.kind === 'subject' && p.subjectId === S.maths)).toMatchObject({ perWeek: 12 });

    vi.mocked(api.saveGradePlan).mockClear();
    const english = screen.getByLabelText('Periods per week for English');
    await user.clear(english);
    await user.tab();
    expect(api.saveGradePlan).not.toHaveBeenCalled();
    expect(english).toHaveValue(Number((grade6.plan.find((p) => p.kind === 'subject' && p.subjectId === S.english) as { perWeek: number }).perWeek));
  });

  it('read-only lists every option subject of a group in stored order, with no picker', async () => {
    flags.readOnly = true;
    const ids = [S.music, S.dancing, S.art, S.pali, S.tamil, 's-gone'];
    const wide = {
      ...ctx,
      grades: ctx.grades.map((g) =>
        g.id === G.g6 ? { ...g, plan: g.plan.map((p) => (p.kind === 'group' && p.key === 'aesthetic' ? { ...p, optionSubjectIds: ids } : p)) } : g,
      ),
    };
    const user = userEvent.setup();
    renderWithSchool(<GradesPage />, { ctx: wide, entries });
    await user.click(screen.getByRole('button', { name: /^Grade 6\b/ }));
    expect(screen.queryByRole('combobox', { name: /Add option/ })).toBeNull();
    const chips = screen.getAllByText(/^(Music|Dancing|Art|Pali|Tamil \(2nd language\)|s-gone)$/, { selector: 'span.truncate' });
    expect(chips.map((c) => c.textContent)).toEqual(['Music', 'Dancing', 'Art', 'Pali', 'Tamil (2nd language)', 's-gone']);
  });

  it('shows all option chips and keeps unknown subject ids removable when editable', async () => {
    const ids = [S.music, S.dancing, S.art, S.pali, 's-gone'];
    const wide = {
      ...ctx,
      grades: ctx.grades.map((g) =>
        g.id === G.g6 ? { ...g, plan: g.plan.map((p) => (p.kind === 'group' && p.key === 'aesthetic' ? { ...p, optionSubjectIds: ids } : p)) } : g,
      ),
    };
    const user = userEvent.setup();
    renderWithSchool(<GradesPage />, { ctx: wide, entries });
    await user.click(screen.getByRole('button', { name: /^Grade 6\b/ }));
    expect(screen.queryByText(/^\+\d+$/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Remove s-gone from Aesthetic' }));
    const saved = vi.mocked(api.saveGradePlan).mock.calls[0]![2];
    expect(saved.find((p) => p.kind === 'group' && p.key === 'aesthetic')).toMatchObject({ optionSubjectIds: [S.music, S.dancing, S.art, S.pali] });
  });

  it('copies another grade plan into this grade and the ticked grades', async () => {
    const user = await openGrade6();
    await user.click(screen.getByRole('button', { name: 'Copy from another grade' }));
    const dialog = screen.getByRole('dialog', { name: 'Copy plan to Grade 6' });
    expect(within(dialog).getByText(/Grade 1 · \d+ items/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('checkbox', { name: 'Grade 1' })).toBeNull();
    await user.click(within(dialog).getByRole('checkbox', { name: 'Grade 12' }));
    expect(within(dialog).getByText(/replaces the plan of Grade 6, Grade 12\./)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Copy plan' }));
    const grade1 = ctx.grades.find((g) => g.id === G.g1)!;
    expect(api.copyGradePlan).toHaveBeenCalledWith(expect.any(String), grade1.plan, [G.g6, G.g12]);
    expect(await screen.findByText('Plan copied to Grade 6, Grade 12.')).toBeInTheDocument();
  });

  it('keeps the copy dialog open with its choices when the write fails', async () => {
    vi.mocked(api.copyGradePlan).mockRejectedValueOnce(new Error('offline'));
    const user = await openGrade6();
    await user.click(screen.getByRole('button', { name: 'Copy from another grade' }));
    const dialog = screen.getByRole('dialog', { name: 'Copy plan to Grade 6' });
    await user.click(within(dialog).getByRole('checkbox', { name: 'Grade 12' }));
    await user.click(within(dialog).getByRole('button', { name: 'Copy plan' }));
    expect(await screen.findByText('Could not save the change. Try again.')).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'Grade 12' })).toBeChecked();
    expect(within(dialog).getByRole('button', { name: 'Copy plan' })).toBeEnabled();
  });

  it('has the page title and a primary + Add grade at the top right', async () => {
    await openGrade6();
    expect(screen.getByRole('heading', { level: 1, name: 'Grades & classes' })).toBeInTheDocument();
    expect(headerActions().at(-1)).toBe('+ Add grade');
    expect(screen.getByRole('heading', { level: 2, name: 'Grade 6 settings' })).toBeInTheDocument();
  });

  it('deletes a grade through the server after confirming, naming its classes', async () => {
    vi.mocked(call).mockResolvedValue({ deleted: true, usedIn: 0 });
    const user = await openGrade6();
    await user.click(screen.getByRole('button', { name: 'Delete grade' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Grade 6?' });
    const names = ctx.classes.filter((c) => c.gradeId === G.g6).map((c) => c.name).sort().join(', ');
    expect(within(dialog).getByText(new RegExp(names))).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(call).toHaveBeenCalledWith('deleteSetupItem', { schoolId: 'siripura', kind: 'grade', id: G.g6 });
    expect(await screen.findByText('Grade 6 deleted')).toBeInTheDocument();
  });

  it('shows the slot count when the grade is in use', async () => {
    vi.mocked(call).mockResolvedValue({ deleted: false, usedIn: 4 });
    const user = await openGrade6();
    await user.click(screen.getByRole('button', { name: 'Delete grade' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await within(dialog).findByText(/used in 4 periods/)).toBeInTheDocument();
  });

  it('links to Subjects and Period templates when they are missing', async () => {
    const user = userEvent.setup();
    renderWithSchool(<GradesPage />, { ctx: { ...ctx, subjects: [], templates: [] }, entries: [] });
    await user.click(screen.getByRole('button', { name: /^Grade 6\b/ }));
    expect(screen.getByRole('link', { name: 'Go to subjects' })).toHaveAttribute('href', '/s/siripura/admin/subjects');
    expect(screen.getByRole('link', { name: 'Go to period templates' })).toHaveAttribute('href', '/s/siripura/admin/templates');
  });

  it('read-only hides every write control', async () => {
    flags.readOnly = true;
    const user = await openGrade6();
    expect(screen.queryByRole('button', { name: /Add class/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Add grade/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete grade' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Add subject|Add group/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Custom plan' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy from another grade' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: /^Add option to Aesthetic/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Remove .* from Aesthetic/ })).toBeNull();
    ['Music', 'Dancing', 'Art'].forEach((n) => expect(screen.getByText(n, { selector: 'span.truncate' })).toBeInTheDocument());
    expect(screen.getByLabelText('Periods per week for Mathematics')).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /^Grade 1\b/ }));
    expect(api.saveGradePlan).not.toHaveBeenCalled();
  });

  it('toggling a row to time waits for a value above zero before saving', async () => {
    const user = await openGrade6();
    await user.click(screen.getByRole('radio', { name: 'Time for Mathematics' }));
    expect(api.saveGradePlan).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Minutes per week for Mathematics')).toHaveValue(null);
    await user.type(screen.getByLabelText('Minutes per week for Mathematics'), '0');
    await user.tab();
    expect(api.saveGradePlan).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Minutes per week for Mathematics'), '50');
    await user.tab();
    const plan = vi.mocked(api.saveGradePlan).mock.calls.at(-1)![2];
    expect(plan.find((p) => p.kind === 'subject' && p.subjectId === S.maths)).toMatchObject({ unit: 'minutes', perWeek: 50 });
  });

  it('shows the specific message and skips the save for an invalid plan', async () => {
    const user = userEvent.setup();
    const bad = {
      ...ctx,
      grades: ctx.grades.map((g) => (g.id === G.g6 ? { ...g, plan: g.plan.map((p, i) => (i === 0 ? { ...p, unit: 'minutes' as const, perWeek: 55, perDay: 10 } : p)) } : g)),
    };
    renderWithSchool(<GradesPage />, { ctx: bad, entries });
    await user.click(screen.getByRole('button', { name: /^Grade 6\b/ }));
    const english = screen.getByLabelText('Periods per week for English');
    await user.clear(english);
    await user.type(english, '4');
    await user.tab();
    expect(api.saveGradePlan).not.toHaveBeenCalled();
    expect(await screen.findByText('Minutes per week must equal minutes per day × 5.')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Custom plan' })[0]!);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save custom plan' }));
    expect(api.setPlanOverride).not.toHaveBeenCalled();
  });

  describe('with a time-based row', () => {
    const timed = {
      ...ctx,
      grades: ctx.grades.map((g) => (g.id === G.g6 ? { ...g, plan: g.plan.map((p) => (p.kind === 'subject' && p.subjectId === S.maths ? { ...p, perWeek: 50, unit: 'minutes' as const } : p)) } : g)),
    };

    async function openTimed() {
      const user = userEvent.setup();
      renderWithSchool(<GradesPage />, { ctx: timed, entries });
      await user.click(screen.getByRole('button', { name: /^Grade 6\b/ }));
      return user;
    }

    it('stores hours and minutes as total minutes', async () => {
      const user = await openTimed();
      expect(screen.getByLabelText('Hours per week for Mathematics')).toHaveValue(0);
      expect(screen.getByLabelText('Minutes per week for Mathematics')).toHaveValue(50);
      const hours = screen.getByLabelText('Hours per week for Mathematics');
      await user.clear(hours);
      await user.type(hours, '3');
      await user.tab();
      const plan = vi.mocked(api.saveGradePlan).mock.calls.at(-1)![2];
      expect(plan.find((p) => p.kind === 'subject' && p.subjectId === S.maths)).toMatchObject({ unit: 'minutes', perWeek: 230 });
    });

    it('per-day minutes set the weekly total to five days', async () => {
      const user = await openTimed();
      await user.type(screen.getByLabelText('Minutes per day for Mathematics'), '10');
      await user.tab();
      const plan = vi.mocked(api.saveGradePlan).mock.calls.at(-1)![2];
      expect(plan.find((p) => p.kind === 'subject' && p.subjectId === S.maths)).toMatchObject({ unit: 'minutes', perWeek: 50, perDay: 10 });
    });

    it('derives the weekly inputs from per-day minutes', async () => {
      const withDay = { ...timed, grades: timed.grades.map((g) => ({ ...g, plan: g.plan.map((p) => (p.kind === 'subject' && p.subjectId === S.maths ? { ...p, perDay: 10 } : p)) })) };
      renderWithSchool(<GradesPage />, { ctx: withDay, entries });
      await userEvent.click(screen.getByRole('button', { name: /^Grade 6\b/ }));
      expect(screen.getByLabelText('Hours per week for Mathematics')).toBeDisabled();
      expect(screen.getByLabelText('Minutes per week for Mathematics')).toBeDisabled();
      expect(screen.getByLabelText('Minutes per day for Mathematics')).toHaveValue(10);
    });

    it('keeps time rows out of the period total', async () => {
      await openTimed();
      expect(screen.getByTestId('plan-total')).toHaveTextContent('34 / 39–40');
    });
  });

  it('hides the period fit for an all-timed plan', async () => {
    renderWithSchool(<GradesPage />, { ctx: mahasen.ctx, entries: [] });
    await userEvent.click(screen.getByRole('button', { name: /^Grade 1\b/ }));
    expect(screen.queryByTestId('plan-total')).not.toBeInTheDocument();
    expect(screen.getByTestId('plan-timed')).toHaveTextContent('17h 30m timed per week');
  });

  it('shows the default staffing for the grade and saves a change', async () => {
    const user = await openGrade6();
    const mode = screen.getByRole('combobox', { name: /^Staffing/ });
    expect(mode).toHaveTextContent('Subject teachers');
    await pickOption(user, mode, 'Class teacher plus specialist teachers');
    expect(api.saveGradeStaffing).toHaveBeenCalledWith('siripura', G.g6, { mode: 'classTeacherPlusSpecialists', specialistSubjectIds: [S.english] });
  });

  it('offers specialist subjects only for class teacher plus specialists', async () => {
    const user = userEvent.setup();
    renderWithSchool(<GradesPage />, { ctx, entries });
    expect(screen.getByRole('combobox', { name: /^Staffing/ })).toHaveTextContent('Class teacher teaches everything');
    expect(screen.queryByRole('combobox', { name: /Specialist subjects/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Grade 6\b/ }));
    expect(screen.queryByRole('combobox', { name: /Specialist subjects/ })).not.toBeInTheDocument();
  });

  it('shows the specialist subjects for a grade set to class teacher plus specialists', async () => {
    const user = userEvent.setup();
    const set = { ...ctx, grades: ctx.grades.map((g) => (g.id === G.g6 ? { ...g, staffing: { mode: 'classTeacherPlusSpecialists' as const, specialistSubjectIds: [S.english] } } : g)) };
    renderWithSchool(<GradesPage />, { ctx: set, entries });
    await user.click(screen.getByRole('button', { name: /^Grade 6\b/ }));
    expect(screen.getByRole('combobox', { name: /^Specialist subjects/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove English from specialist subjects' })).toBeInTheDocument();
    expect(screen.queryByText('Using the default for this grade.')).not.toBeInTheDocument();
  });
});

describe('grades page on a phone', () => {
  let restore: () => void = () => undefined;
  beforeEach(() => {
    restore = installMatchMedia(390);
    Element.prototype.scrollTo = vi.fn();
  });
  afterEach(() => restore());

  it('folds classes and staffing into a summary row', async () => {
    const user = userEvent.setup();
    renderWithSchool(<GradesPage />, { ctx, entries });
    const summary = screen.getByText('Classes and staffing');
    expect(summary.closest('details')).not.toHaveAttribute('open');
    expect(summary.closest('summary')).toHaveTextContent(/1A · CT Mrs\. S\. Wickramasinghe/);
    await user.click(summary);
    expect(summary.closest('details')).toHaveAttribute('open');
  });

  it('moves Delete grade under the ⋯ menu', async () => {
    const user = userEvent.setup();
    renderWithSchool(<GradesPage />, { ctx, entries });
    expect(screen.queryByRole('button', { name: 'Delete grade' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More actions for this grade' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete grade' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('keeps each subject on one row with a short unit label and no per week text', () => {
    renderWithSchool(<GradesPage />, { ctx, entries });
    expect(screen.queryByText('per week')).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio', { name: /^Periods for / })[0]).toHaveTextContent('Per');
    for (const b of screen.getAllByRole('button', { name: /^Remove / })) expect(b).toHaveClass('h-11', 'w-11');
  });
});

describe('empty grades', () => {
  it('shows a single add button, in the empty state', () => {
    renderWithSchool(<GradesPage />, { ctx: { ...ctx, grades: [], classes: [] }, entries: [] });
    expect(screen.getAllByRole('button', { name: '+ Add grade' })).toHaveLength(1);
    expect(screen.getByText('No grades yet')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Grades' })).not.toBeInTheDocument();
  });
});

describe('one class per class teacher', () => {
  it('disables a teacher who already owns another class, with the class named', async () => {
    const user = await openGrade6();
    const card = screen.getByText('6B').closest('[data-testid="class-card"]') as HTMLElement;
    await user.click(within(card).getByRole('combobox', { name: /^Class teacher/ }));
    const taken = screen.getByRole('option', { name: /P\. Bandara/ });
    expect(taken).toHaveAttribute('aria-disabled', 'true');
    expect(taken).toHaveTextContent('Class teacher of 6A');
    await user.click(taken);
    expect(api.setClassTemplate).not.toHaveBeenCalled();
  });
});

describe('changing a class teacher', () => {
  const c1b = 'c-1b';
  const primary = {
    ...ctx,
    classes: [...ctx.classes, { id: c1b, gradeId: G.g1, name: '1B', classTeacherId: T.kumari, templateId: ctx.classes[0]!.templateId }],
  };
  const row = (classId: string, from: string | null, to: string | null, over = {}) => ({ classId, from, to, assigned: 0, unassigned: 0, busy: [], others: 0, wrongGrade: false, ...over });
  const card = (name: string) => screen.getByText(name, { selector: 'strong' }).closest('[data-testid="class-card"]') as HTMLElement;
  const teacherSelect = (name: string) => within(card(name)).getByRole('combobox', { name: /^Class teacher/ });

  function open() {
    const user = userEvent.setup();
    renderWithSchool(<GradesPage />, { ctx: primary, entries });
    return user;
  }

  it('offers a swap for a primary teacher who has another class and saves both changes', async () => {
    const changes = [
      { classId: C.c1a, from: T.wickramasinghe, to: T.kumari },
      { classId: c1b, from: T.kumari, to: T.wickramasinghe },
    ];
    vi.mocked(api.setClassTeachers).mockResolvedValue({
      classes: [row(C.c1a, T.wickramasinghe, T.kumari, { assigned: 30 }), row(c1b, T.kumari, T.wickramasinghe, { assigned: 1, others: 2 })],
      overLimit: [],
    });
    const user = open();
    await pickOption(user, teacherSelect('1A'), /Kumari.*Class teacher of 1B/);
    const dialog = await screen.findByRole('dialog', { name: 'Swap the class teachers of 1A and 1B?' });
    expect(api.setClassTeachers).toHaveBeenCalledExactlyOnceWith('siripura', changes, true);
    expect(dialog).toHaveTextContent(/30 lessons go to .*Kumari/);
    expect(dialog).toHaveTextContent(/1 lesson goes to .*Wickramasinghe/);
    expect(dialog).toHaveTextContent('2 lessons taught by other teachers do not change.');
    await user.click(within(dialog).getByRole('button', { name: 'Swap' }));
    expect(api.setClassTeachers).toHaveBeenLastCalledWith('siripura', changes);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('Class teacher saved.')).toBeInTheDocument();
  });

  it('keeps a grade 6 class teacher unavailable to a primary class', async () => {
    const user = open();
    await user.click(teacherSelect('1A'));
    expect(screen.getByRole('option', { name: /P\. Bandara/ })).toHaveAttribute('aria-disabled', 'true');
  });

  it('removing a class teacher shows what is left with no teacher, and cancel saves nothing', async () => {
    vi.mocked(api.setClassTeachers).mockResolvedValue({ classes: [row(C.c1a, T.wickramasinghe, null, { unassigned: 30 })], overLimit: [] });
    const user = open();
    await pickOption(user, teacherSelect('1A'), 'Not assigned');
    const dialog = await screen.findByRole('dialog', { name: 'Remove the class teacher of 1A?' });
    expect(dialog).toHaveTextContent('30 lessons stay in the timetable with no teacher.');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(api.setClassTeachers).toHaveBeenCalledTimes(1);
  });

  it('lists busy lessons, a grade mismatch and days over the limit', async () => {
    vi.mocked(api.setClassTeachers).mockResolvedValue({
      classes: [row(C.c1a, T.wickramasinghe, T.fernando, { assigned: 29, busy: [{ day: 1, period: 2, subjectId: S.maths }], wrongGrade: true })],
      overLimit: [{ teacherId: T.fernando, day: 0, load: 8, max: 7 }],
    });
    const user = open();
    await pickOption(user, teacherSelect('1A'), /Fernando/);
    const dialog = await screen.findByRole('dialog', { name: 'Change the class teacher of 1A?' });
    expect(dialog).toHaveTextContent(/is busy during 1 lesson of 1A/);
    expect(dialog).toHaveTextContent('Tuesday P2 · Mathematics');
    expect(dialog).toHaveTextContent(/Grade 1 is not in the grades .*Fernando teaches/);
    expect(dialog).toHaveTextContent(/will have 8 periods on Monday\. The daily limit is 7/);
  });

  it('saves straight away when no lessons move', async () => {
    vi.mocked(api.setClassTeachers).mockResolvedValue({ classes: [row(C.c1a, T.wickramasinghe, null)], overLimit: [] });
    const user = open();
    await pickOption(user, teacherSelect('1A'), 'Not assigned');
    expect(api.setClassTeachers).toHaveBeenLastCalledWith('siripura', [{ classId: C.c1a, from: T.wickramasinghe, to: null }]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('changes a grade 6 class teacher in one call with no dialog', async () => {
    const user = await openGrade6();
    await pickOption(user, teacherSelect('6B'), 'Not assigned');
    expect(api.setClassTeachers).toHaveBeenCalledExactlyOnceWith('siripura', [{ classId: C.c6b, from: T.perera, to: null }]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['stale', 'The class teachers have changed. Check the list and try again.'],
    ['busy', 'Someone else is saving to this timetable. Try again in a moment.'],
    ['invalid', 'Could not save the change. Try again.'],
  ] as const)('keeps the dialog open and explains a %s error', async (code, message) => {
    vi.mocked(api.setClassTeachers)
      .mockResolvedValueOnce({ classes: [row(C.c1a, T.wickramasinghe, null, { unassigned: 1 })], overLimit: [] })
      .mockRejectedValueOnce(new ApiError(code, code));
    const user = open();
    await pickOption(user, teacherSelect('1A'), 'Not assigned');
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('suggesting subjects for a new class', () => {
  const standard = STANDARD_SUBJECTS.map((s) => ({ ...s, id: s.short }));
  const base: SchoolContext = {
    ...ctx,
    subjects: standard,
    grades: [
      { id: 'g3', number: 3, plan: [] },
      { id: G.g6, number: 6, plan: [] },
      { id: 'g10', number: 10, plan: [] },
    ],
    classes: ctx.classes.filter((c) => c.gradeId === G.g6),
  };

  async function add(over: Partial<SchoolContext> = {}, { grade = 6, year = '2027' } = {}) {
    const user = userEvent.setup();
    renderWithSchool(<GradesPage />, { ctx: { ...base, ...over }, years: [{ id: 'y', label: year, status: 'draft' }] });
    await user.click(screen.getByRole('button', { name: new RegExp(`^Grade ${grade}\\b`) }));
    await user.click(screen.getByRole('button', { name: /^\+ Add class/ }));
    return user;
  }
  const suggestion = () => screen.queryByRole('dialog', { name: /^Suggested subjects/ });

  it('creates the class, then opens the dialog', async () => {
    let created = () => undefined as void;
    vi.mocked(api.addClass).mockReturnValue(new Promise((r) => (created = r)));
    await add();
    expect(api.addClass).toHaveBeenCalledWith('siripura', { gradeId: G.g6, name: '6D', templateId: 'tpl-short-friday' });
    expect(suggestion()).not.toBeInTheDocument();
    created();
    expect(await screen.findByRole('dialog', { name: 'Suggested subjects for Grade 6' })).toBeInTheDocument();
    expect(screen.getByText('From the Ministry timetable for 2027. You can change anything after.')).toBeInTheDocument();
  });

  it('uses the selected year, not the first one', async () => {
    const user = userEvent.setup();
    const years = [{ id: 'y1', label: '2027', status: 'published' as const }, { id: 'y2', label: '2028', status: 'draft' as const }];
    renderWithSchool(<GradesPage />, { ctx: base, years, yearId: 'y2' });
    await user.click(screen.getByRole('button', { name: /^Grade 6\b/ }));
    await user.click(screen.getByRole('button', { name: /^\+ Add class/ }));
    expect(await screen.findByText('From the Ministry timetable for 2028. You can change anything after.')).toBeInTheDocument();
  });

  it('measures the plan against the template of the new class', async () => {
    await add();
    expect(within(suggestion()!).getByText('40 / 39')).toBeInTheDocument();
  });

  it('keeps the class and writes no plan when skipped', async () => {
    const user = await add();
    await user.click(screen.getByRole('button', { name: 'Skip' }));
    expect(suggestion()).not.toBeInTheDocument();
    expect(api.addClass).toHaveBeenCalledOnce();
    expect(api.applySuggestedPlan).not.toHaveBeenCalled();
  });

  it('saves the suggestion and says so', async () => {
    vi.mocked(api.applySuggestedPlan).mockResolvedValue(true);
    const user = await add();
    await user.click(screen.getByRole('button', { name: 'Use these subjects' }));
    expect(api.applySuggestedPlan).toHaveBeenCalledExactlyOnceWith('siripura', G.g6, expect.arrayContaining([{ kind: 'subject', subjectId: 'Sin', perWeek: 5 }]));
    expect(await screen.findByText('Subjects added to Grade 6.')).toBeInTheDocument();
    expect(suggestion()).not.toBeInTheDocument();
  });

  it('says nothing changed when the grade got a plan meanwhile', async () => {
    vi.mocked(api.applySuggestedPlan).mockResolvedValue(false);
    const user = await add();
    await user.click(screen.getByRole('button', { name: 'Use these subjects' }));
    expect(await screen.findByText('Grade 6 already has a plan. Nothing was changed.')).toBeInTheDocument();
    expect(suggestion()).not.toBeInTheDocument();
  });

  it('keeps the dialog open when the save fails', async () => {
    vi.mocked(api.applySuggestedPlan).mockRejectedValue(new Error('offline'));
    const user = await add();
    await user.click(screen.getByRole('button', { name: 'Use these subjects' }));
    expect(await screen.findByText('Could not save the change. Try again.')).toBeInTheDocument();
    expect(suggestion()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use these subjects' })).toBeEnabled();
  });

  it('shows an error and no dialog when the class is not created', async () => {
    vi.mocked(api.addClass).mockRejectedValue(new Error('denied'));
    await add();
    expect(await screen.findByText('Could not save the change. Try again.')).toBeInTheDocument();
    expect(suggestion()).not.toBeInTheDocument();
  });

  it.each<[string, Partial<SchoolContext>, { grade?: number; year?: string }]>([
    ['the grade has a plan', { grades: [{ id: G.g6, number: 6, plan: [{ kind: 'subject', subjectId: 'Math', perWeek: 5 }] }] }, {}],
    ['no suggested subject is in the school list', { subjects: [{ id: 'x', nameEn: 'Chess', nameSi: 'චෙස්', short: 'Chs', color: '#ffffff' }] }, {}],
    ['the Ministry has no plan for that grade and year', {}, { grade: 10, year: '2029' }],
  ])('does not open when %s', async (_why, over, opts) => {
    await add(over, opts);
    expect(api.addClass).toHaveBeenCalledOnce();
    expect(suggestion()).not.toBeInTheDocument();
  });

  it('starts from the school medium', async () => {
    await add({ school: { ...ctx.school, medium: ['en', 'ta'] } });
    expect(screen.getByRole('combobox', { name: /^Main language/ })).toHaveTextContent('Tamil');
    expect(screen.getByRole('combobox', { name: /^Religion/ })).toHaveTextContent('Saivaneri');
  });

  it('gives the first class of a grade the template made for that grade', async () => {
    const primary: PeriodTemplate = { ...ctx.templates[0]!, id: 'tpl-3-4', name: 'Grades 3–4', isDefault: false, grades: [3, 4] };
    await add({ templates: [...ctx.templates, primary] }, { grade: 3 });
    expect(api.addClass).toHaveBeenCalledWith('siripura', { gradeId: 'g3', name: '3A', templateId: 'tpl-3-4' });
  });
});
