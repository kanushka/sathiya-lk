// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { initSentry, reactErrorHandler } from './lib/sentry';
import { applyDefaultBrand } from './lib/theme';
import './index.css';

initSentry();
applyDefaultBrand();

const root = document.getElementById('root');
if (root) {
  createRoot(root, {
    onUncaughtError: reactErrorHandler(),
    onCaughtError: reactErrorHandler(),
    onRecoverableError: reactErrorHandler(),
  }).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
