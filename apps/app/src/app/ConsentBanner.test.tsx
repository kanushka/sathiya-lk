// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONSENT_KEY, resetAnalyticsForTests } from '../lib/analytics';
import { renderWithI18n } from '../test/render';
import { AnalyticsSettingsLink, ConsentBanner } from './ConsentBanner';

const ga = vi.hoisted(() => ({
  isSupported: vi.fn(async () => true),
  setConsent: vi.fn(),
  getAnalytics: vi.fn(() => ({})),
  setAnalyticsCollectionEnabled: vi.fn(),
  logEvent: vi.fn(),
}));
vi.mock('firebase/analytics', () => ga);
vi.mock('../lib/firebase', () => ({ app: {} }));

const text = 'May we use Google Analytics to count visits and improve this app? It stays off unless you allow it.';

function prod() {
  vi.stubEnv('PROD', true);
  vi.stubEnv('VITE_FIREBASE_ENV', '');
  vi.stubEnv('VITE_USE_EMULATORS', '');
}

beforeEach(() => resetAnalyticsForTests());
afterEach(() => vi.unstubAllEnvs());

describe('ConsentBanner', () => {
  it('asks in production and remembers Allow', async () => {
    prod();
    renderWithI18n(<ConsentBanner />);
    expect(screen.getByRole('region', { name: 'Analytics consent' })).toHaveTextContent(text);
    await userEvent.click(screen.getByRole('button', { name: 'Allow analytics' }));
    expect(screen.queryByRole('region', { name: 'Analytics consent' })).toBeNull();
    expect(localStorage.getItem(CONSENT_KEY)).toBe('granted');
  });

  it('remembers No thanks and stays closed', async () => {
    prod();
    const { unmount } = renderWithI18n(<ConsentBanner />);
    await userEvent.click(screen.getByRole('button', { name: 'No thanks' }));
    expect(localStorage.getItem(CONSENT_KEY)).toBe('denied');
    unmount();
    renderWithI18n(<ConsentBanner />);
    expect(screen.queryByRole('region', { name: 'Analytics consent' })).toBeNull();
    expect(ga.getAnalytics).not.toHaveBeenCalled();
  });

  it('reopens from Analytics settings and returns focus there', async () => {
    prod();
    localStorage.setItem(CONSENT_KEY, 'denied');
    renderWithI18n(
      <>
        <AnalyticsSettingsLink />
        <ConsentBanner />
      </>,
    );
    expect(screen.queryByRole('region', { name: 'Analytics consent' })).toBeNull();
    const settings = screen.getByRole('button', { name: 'Analytics settings' });
    await userEvent.click(settings);
    expect(screen.getByRole('button', { name: 'Allow analytics' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'No thanks' }));
    expect(screen.queryByRole('region', { name: 'Analytics consent' })).toBeNull();
    expect(settings).toHaveFocus();
  });

  it('shows neither banner nor settings link outside production builds', () => {
    renderWithI18n(
      <>
        <AnalyticsSettingsLink />
        <ConsentBanner />
      </>,
    );
    expect(screen.queryByRole('region', { name: 'Analytics consent' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Analytics settings' })).toBeNull();
  });

  it('stays hidden in emulator (e2e) builds', () => {
    prod();
    vi.stubEnv('VITE_USE_EMULATORS', 'true');
    renderWithI18n(<ConsentBanner />);
    expect(screen.queryByRole('region', { name: 'Analytics consent' })).toBeNull();
  });
});
