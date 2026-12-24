// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { useCallback, useEffect, useRef, useState } from 'react';

export interface Preview<T> {
  /** The latest answer. While loading it can still be the one for the previous key. */
  data: T | null;
  loading: boolean;
  error: unknown;
  reload: () => void;
}

/** Asks the server what a change would do, again whenever the key changes. */
export function usePreview<T>(key: string, load: () => Promise<T>): Preview<T> {
  const [state, setState] = useState<{ key: string; run: number; data: T | null; error: unknown }>({ key: '', run: -1, data: null, error: null });
  const [run, setRun] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let live = true;
    loadRef.current().then(
      (data) => live && setState({ key, run, data, error: null }),
      (error: unknown) => live && setState((s) => ({ key, run, data: s.data, error })),
    );
    return () => {
      live = false;
    };
  }, [key, run]);

  const current = state.key === key && state.run === run;
  return { data: state.data, loading: !current, error: current ? state.error : null, reload: useCallback(() => setRun((n) => n + 1), []) };
}
