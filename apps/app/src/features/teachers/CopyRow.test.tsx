// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithI18n } from '../../test/render';
import { ToastProvider } from '../../ui/Toast';
import { CopyRow, withoutHost } from './CopyRow';

const url = 'https://sathiya.lk/join/abc';
const writeText = vi.fn();

function setup(props: Partial<Parameters<typeof CopyRow>[0]> = {}) {
  return renderWithI18n(
    <ToastProvider>
      <CopyRow title="Join link" url={url} copyLabel="Copy join link" {...props} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  writeText.mockReset();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('CopyRow', () => {
  it('shows the title and the full link by default', () => {
    setup();
    expect(screen.getByRole('region', { name: 'Join link' })).toBeInTheDocument();
    expect(screen.getByText(url)).toBeInTheDocument();
  });

  it('shows the shorter text when given and still copies the full link', async () => {
    writeText.mockResolvedValue(undefined);
    setup({ shown: withoutHost(url) });
    expect(screen.getByText('sathiya.lk/join/abc')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy join link' }));
    });
    expect(writeText).toHaveBeenCalledWith(url);
  });

  it('confirms the copy, then goes back to Copy after two seconds', async () => {
    writeText.mockResolvedValue(undefined);
    setup();
    const button = screen.getByRole('button', { name: 'Copy join link' });
    expect(button).toHaveTextContent('Copy');
    await act(async () => {
      fireEvent.click(button);
    });
    expect(button).toHaveTextContent('Copied!');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(button).toHaveTextContent('Copy');
    expect(button).not.toHaveTextContent('Copied!');
  });

  it('tells the user when the clipboard is unavailable', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    setup();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy join link' }));
    });
    expect(screen.getByText('Could not copy. Select the link and copy it.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy join link' })).toHaveTextContent('Copy');
  });

  it('renders trailing content and children', () => {
    setup({ trailing: <span>trail</span>, children: <p>extra</p> });
    expect(screen.getByText('trail')).toBeInTheDocument();
    expect(screen.getByText('extra')).toBeInTheDocument();
  });
});

describe('withoutHost', () => {
  it('strips the scheme only', () => {
    expect(withoutHost('http://a.lk/x')).toBe('a.lk/x');
    expect(withoutHost('https://a.lk/x')).toBe('a.lk/x');
    expect(withoutHost('a.lk/x')).toBe('a.lk/x');
  });
});
