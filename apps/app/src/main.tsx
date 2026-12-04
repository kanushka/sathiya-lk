// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { initAnalytics } from './lib/analytics';
import { captureSignupSource } from './lib/signupSource';
import { applyDefaultBrand } from './lib/theme';
import './index.css';

captureSignupSource(window.location.href, document.referrer);
applyDefaultBrand();
void initAnalytics();

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
