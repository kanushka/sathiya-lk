// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { sentryEnabled } from './instrument';
import { StrictMode } from 'react';
import { createRoot, type RootOptions } from 'react-dom/client';
import { App } from './app/App';
import { initAnalytics } from './lib/analytics';
import { reactErrorHandler } from './lib/sentry';
import { captureSignupSource } from './lib/signupSource';
import { applyDefaultBrand } from './lib/theme';
import './index.css';

captureSignupSource(window.location.href, document.referrer);
applyDefaultBrand();
void initAnalytics();

const sentryRootOptions: RootOptions = {
  onUncaughtError: reactErrorHandler(),
  onCaughtError: reactErrorHandler(),
  onRecoverableError: reactErrorHandler(),
};

const root = document.getElementById('root');
if (root) {
  createRoot(root, sentryEnabled ? sentryRootOptions : undefined).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
