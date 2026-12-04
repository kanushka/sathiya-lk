// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Subject } from '@sathiya/core';
import { placedShare, SolvingChips } from './SolvingChips';

const subjects: Subject[] = [{ id: 's1', nameEn: 'Mathematics', nameSi: 'ගණිතය', short: 'Math', color: '#D4ECEA' }];

describe('placedShare', () => {
  it('is empty before any progress', () => {
    expect(placedShare(undefined, undefined)).toBe(0);
  });

  it('starts part full and is full when nothing is left unplaced', () => {
    expect(placedShare(50, 50)).toBeCloseTo(0.4);
    expect(placedShare(25, 50)).toBeCloseTo(0.7);
    expect(placedShare(0, 50)).toBe(1);
    expect(placedShare(0, 0)).toBe(1);
  });
});

describe('SolvingChips', () => {
  afterEach(() => vi.useRealTimers());

  it('drops subject chips into the slots as the best count falls', () => {
    vi.useFakeTimers();
    const { rerender } = render(<SolvingChips subjects={subjects} best={undefined} />);
    expect(screen.getByTestId('solving-chips').children).toHaveLength(30);
    expect(screen.queryAllByText('Math')).toHaveLength(0);

    rerender(<SolvingChips subjects={subjects} best={10} />);
    act(() => vi.advanceTimersByTime(140 * 4));
    expect(screen.queryAllByText('Math').length).toBeGreaterThan(0);
  });
});
