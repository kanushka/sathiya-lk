// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { useRef } from 'react';

/** Keeps the last value while `held`, so a form being saved is not checked against its own new record in the live list. */
export function useHeldWhile<T>(value: T, held: boolean): T {
  const last = useRef(value);
  if (!held) last.current = value;
  return last.current;
}
