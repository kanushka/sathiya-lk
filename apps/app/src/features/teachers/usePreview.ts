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
  const [state, setState] = useState<{ key: string; run: number; pending: boolean; data: T | null; error: unknown }>({ key, run: 0, pending: true, data: null, error: null });
  const [run, setRun] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let live = true;
    setState((s) => ({ key, run, pending: true, data: s.data, error: null }));
    loadRef.current().then(
      (data) => live && setState({ key, run, pending: false, data, error: null }),
      (error: unknown) => live && setState((s) => ({ key, run, pending: false, data: s.data, error })),
    );
    return () => {
      live = false;
    };
  }, [key, run]);

  const current = state.key === key && state.run === run && !state.pending;
  return { data: state.data, loading: !current, error: current ? state.error : null, reload: useCallback(() => setRun((n) => n + 1), []) };
}
