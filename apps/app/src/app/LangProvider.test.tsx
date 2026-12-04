// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useTranslation } from 'react-i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fb = vi.hoisted(() => ({ user: null as { uid: string } | null }));

vi.mock('../lib/firebase', () => ({ db: {} }));
vi.mock('./AuthProvider', () => ({ useAuth: () => ({ user: fb.user }) }));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db: unknown, path: string) => ({ path })),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
}));

import { getDoc, setDoc } from 'firebase/firestore';
import { initialLang, LangProvider, useLang, useMaybeLang } from './LangProvider';

function Probe() {
  const { lang, setLang } = useLang();
  const { t } = useTranslation('common');
  return (
    <div>
      <span data-testid="lang">{lang}</span>
      <span data-testid="copy">{t('clipboard.copy')}</span>
      <button onClick={() => setLang('si')}>si</button>
    </div>
  );
}

function setNavigatorLanguage(language: string) {
  Object.defineProperty(navigator, 'language', { value: language, configurable: true });
}

beforeEach(() => {
  vi.resetAllMocks();
  fb.user = null;
  setNavigatorLanguage('en-US');
  document.documentElement.lang = '';
});

describe('initialLang', () => {
  it('prefers the stored choice', () => {
    localStorage.setItem('sathiya.lang', 'si');
    expect(initialLang()).toBe('si');
  });

  it('ignores an invalid stored value and uses the browser language', () => {
    localStorage.setItem('sathiya.lang', 'fr');
    setNavigatorLanguage('SI-LK');
    expect(initialLang()).toBe('si');
    setNavigatorLanguage('de');
    expect(initialLang()).toBe('en');
  });

  it('falls back to the browser language when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    setNavigatorLanguage('si');
    expect(initialLang()).toBe('si');
    vi.restoreAllMocks();
  });
});

describe('LangProvider', () => {
  it('sets the document language and translates', () => {
    render(
      <LangProvider>
        <Probe />
      </LangProvider>,
    );
    expect(screen.getByTestId('lang')).toHaveTextContent('en');
    expect(screen.getByTestId('copy')).toHaveTextContent('Copy');
    expect(document.documentElement.lang).toBe('en');
    expect(getDoc).not.toHaveBeenCalled();
  });

  it('switches language and remembers it locally when signed out', async () => {
    render(
      <LangProvider>
        <Probe />
      </LangProvider>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'si' }));
    expect(screen.getByTestId('lang')).toHaveTextContent('si');
    expect(screen.getByTestId('copy')).not.toHaveTextContent('Copy');
    expect(document.documentElement.lang).toBe('si');
    expect(localStorage.getItem('sathiya.lang')).toBe('si');
    expect(setDoc).not.toHaveBeenCalled();
  });

  it('saves the choice to the user profile when signed in, ignoring write failures', async () => {
    fb.user = { uid: 'u1' };
    vi.mocked(getDoc).mockResolvedValue({ data: () => undefined } as never);
    vi.mocked(setDoc).mockRejectedValue(new Error('offline'));
    render(
      <LangProvider>
        <Probe />
      </LangProvider>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'si' }));
    expect(setDoc).toHaveBeenCalledWith({ path: 'users/u1' }, { lang: 'si' }, { merge: true });
    expect(screen.getByTestId('lang')).toHaveTextContent('si');
  });

  it("adopts the language saved on the user's profile", async () => {
    fb.user = { uid: 'u1' };
    vi.mocked(getDoc).mockResolvedValue({ data: () => ({ lang: 'si' }) } as never);
    render(
      <LangProvider>
        <Probe />
      </LangProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('lang')).toHaveTextContent('si'));
    expect(localStorage.getItem('sathiya.lang')).toBe('si');
  });

  it('keeps the current language when the saved value is invalid or the read fails', async () => {
    fb.user = { uid: 'u1' };
    vi.mocked(getDoc).mockResolvedValueOnce({ data: () => ({ lang: 'xx' }) } as never);
    const { unmount } = render(
      <LangProvider>
        <Probe />
      </LangProvider>,
    );
    await waitFor(() => expect(getDoc).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.getByTestId('lang')).toHaveTextContent('en');
    unmount();

    vi.mocked(getDoc).mockRejectedValueOnce(new Error('denied'));
    render(
      <LangProvider>
        <Probe />
      </LangProvider>,
    );
    await act(async () => undefined);
    expect(screen.getByTestId('lang')).toHaveTextContent('en');
  });
});

describe('language hooks', () => {
  it('useMaybeLang is null outside the provider and useLang throws', () => {
    function Maybe() {
      return <span>{useMaybeLang() === null ? 'none' : 'some'}</span>;
    }
    render(<Maybe />);
    expect(screen.getByText('none')).toBeInTheDocument();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Probe />)).toThrow('useLang must be used inside LangProvider');
    spy.mockRestore();
  });
});
