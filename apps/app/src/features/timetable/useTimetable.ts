// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { teacherDisplayName, withTeacherIds, type ApplyAutoFillReq, type ApplyAutoFillRes, type Conflict, type Entry, type EntryDraft, type EntryMove, type SchoolContext } from '@sathiya/core';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSchool, useYear } from '../../app/SchoolProvider';
import { ApiError, call, isSchoolDisabled } from '../../lib/callable';
import { useToast } from '../../ui/Toast';

export interface TimetableApi {
  saveEntry(req: { schoolId: string; yearId: string; entry: EntryDraft }): Promise<{ entryId: string }>;
  moveEntries(req: { schoolId: string; yearId: string; moves: EntryMove[] }): Promise<{ ok: true }>;
  deleteEntry(req: { schoolId: string; yearId: string; entryId: string }): Promise<{ ok: true }>;
  applyAutoFill(req: ApplyAutoFillReq): Promise<ApplyAutoFillRes>;
}

// Matches the applyAutoFill server timeout; the callable default (70 s) would give up while a big write is still running.
const APPLY_TIMEOUT_MS = 300_000;

const defaultApi: TimetableApi = {
  saveEntry: (req) => call('saveEntry', req),
  moveEntries: (req) => call('moveEntries', req),
  deleteEntry: (req) => call('deleteEntry', req),
  applyAutoFill: (req) => call('applyAutoFill', req, { timeout: APPLY_TIMEOUT_MS }),
};

export const TimetableApiContext = createContext<TimetableApi>(defaultApi);

export interface UseTimetable {
  ctx: SchoolContext;
  entries: Entry[];
  save(d: EntryDraft): Promise<boolean>;
  move(moves: EntryMove[]): Promise<boolean>;
  remove(id: string): Promise<boolean>;
  pending: boolean;
}

interface AddedRec { entry: Entry; settled: boolean; serverId?: string }
interface MovedRec { to: EntryMove; settled: boolean }
interface RemovedRec { settled: boolean }
interface Overlay {
  added: Map<string, AddedRec>;
  removed: Map<string, RemovedRec>;
  /** Places only, so the rest of a moved lesson always comes from the server. */
  moved: Map<string, MovedRec>;
}

const emptyOverlay = (): Overlay => ({ added: new Map(), removed: new Map(), moved: new Map() });

const sameContent = (a: Entry, b: Entry) =>
  sameSlotKey(a) === sameSlotKey(b) && JSON.stringify(a.lessons) === JSON.stringify(b.lessons) && (a.groupKey ?? null) === (b.groupKey ?? null);

const sameSlotKey = (e: Pick<Entry, 'day' | 'period' | 'classIds' | 'lessons' | 'groupKey'>) =>
  JSON.stringify([e.day, e.period, [...e.classIds].sort(), e.lessons.map((l) => `${l.subjectId}:${l.teacherId ?? ''}`).sort(), e.groupKey ?? null]);

function conflictsOf(err: ApiError): Conflict[] {
  const c = (err.details as { conflicts?: unknown } | undefined)?.conflicts;
  return Array.isArray(c) ? (c as Conflict[]) : [];
}

export function useTimetable(): UseTimetable {
  const ctx = useSchool();
  const { entries: serverEntries, yearId } = useYear();
  const api = useContext(TimetableApiContext);
  const toast = useToast();
  const { t, i18n } = useTranslation('timetable');
  const [overlay, setOverlay] = useState<Overlay>(emptyOverlay);
  const [inflight, setInflight] = useState(0);
  const tempId = useRef(0);
  const cancelled = useRef(new Set<string>());
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;
  const serverRef = useRef(serverEntries);
  serverRef.current = serverEntries;

  useEffect(() => {
    setOverlay((o) => {
      const added = new Map([...o.added].filter(([, v]) => !v.settled));
      // A snapshot can predate a settled delete, so keep hiding the entry until the server copy is gone.
      const removed = new Map([...o.removed].filter(([id, v]) => !v.settled || serverEntries.some((e) => e.id === id)));
      const moved = new Map([...o.moved].filter(([, v]) => !v.settled));
      if (added.size === o.added.size && removed.size === o.removed.size && moved.size === o.moved.size) return o;
      return { added, removed, moved };
    });
  }, [serverEntries]);

  const entries = useMemo(() => {
    const byId = new Map(serverEntries.map((e) => [e.id, e]));
    const slots = new Set(serverEntries.map(sameSlotKey));
    // A settled save shows the server copy once it matches what was saved; a no-op save brings no new snapshot.
    const caughtUp = (v: AddedRec) => {
      const server = v.serverId ? byId.get(v.serverId) : undefined;
      return !!server && (!v.settled || sameContent(server, v.entry));
    };
    const shadows = (e: Entry) => {
      const rec = overlay.added.get(e.id);
      return !!rec && !(rec.settled && caughtUp(rec));
    };
    const base = serverEntries.filter((e) => !overlay.removed.has(e.id) && !shadows(e));
    const added = [...overlay.added.entries()].filter(([id, v]) =>
      v.serverId ? !caughtUp(v) : !id.startsWith('tmp-') || !slots.has(sameSlotKey(v.entry)),
    );
    return [...base, ...added.map(([, v]) => v.entry)].map((e) => {
      const to = overlay.moved.get(e.id)?.to;
      return to ? { ...e, day: to.day, period: to.period } : e;
    });
  }, [serverEntries, overlay]);

  const reportError = useCallback(
    (err: unknown) => {
      const e = err instanceof ApiError ? err : null;
      if (e?.code === 'clash') {
        const items = conflictsOf(e).map((c) => {
          if (c.kind === 'teacher') {
            const teacher = ctx.teachers.find((x) => x.id === c.id);
            return t('errors.conflict.teacher', { name: teacher ? teacherDisplayName(teacher, i18n.language === 'si' ? 'si' : 'en') : c.id });
          }
          const cls = ctx.classes.find((x) => x.id === c.id);
          return t('errors.conflict.class', { name: cls?.name ?? c.id });
        });
        toast.show(t('errors.clash', { items: items.join('; ') }), 'error');
      } else if (e?.code === 'stale') toast.show(t('errors.stale'), 'error');
      else if (e?.code === 'busy') toast.show(t('errors.busy'), 'error');
      else if (!yearId) toast.show(t('errors.noYear'), 'error');
      else toast.show(t(isSchoolDisabled(err) ? 'shell:suspended.writeBlocked' : 'errors.generic'), 'error');
    },
    [ctx.teachers, ctx.classes, yearId, t, toast],
  );

  const save = useCallback(
    async (draft: EntryDraft): Promise<boolean> => {
      const id = draft.id ?? `tmp-${++tempId.current}`;
      const optimistic: Entry = { ...withTeacherIds(draft), id };
      const rec: AddedRec = { entry: optimistic, settled: false };
      setOverlay((o) => {
        const moved = new Map(o.moved);
        moved.delete(id);
        return { ...o, added: new Map(o.added).set(id, rec), moved };
      });
      setInflight((n) => n + 1);
      try {
        const res = await api.saveEntry({ schoolId: ctx.school.id, yearId, entry: draft });
        if (cancelled.current.delete(id)) {
          const del: RemovedRec = { settled: false };
          setOverlay((o) => ({ ...o, removed: new Map(o.removed).set(res.entryId, del) }));
          try {
            await api.deleteEntry({ schoolId: ctx.school.id, yearId, entryId: res.entryId });
            setOverlay((o) => (o.removed.get(res.entryId) === del ? { ...o, removed: new Map(o.removed).set(res.entryId, { settled: true }) } : o));
          } catch (err) {
            setOverlay((o) => {
              if (o.removed.get(res.entryId) !== del) return o;
              const removed = new Map(o.removed);
              removed.delete(res.entryId);
              return { ...o, removed };
            });
            reportError(err);
          }
          return true;
        }
        const alreadyOnServer = !draft.id && serverRef.current.some((e) => e.id === res.entryId);
        setOverlay((o) => {
          if (o.added.get(id) !== rec) return o;
          const added = new Map(o.added);
          if (alreadyOnServer || o.removed.has(res.entryId)) added.delete(id);
          else added.set(id, { ...rec, settled: true, serverId: res.entryId });
          return { ...o, added };
        });
        return true;
      } catch (err) {
        setOverlay((o) => {
          if (o.added.get(id) !== rec) return o;
          const added = new Map(o.added);
          added.delete(id);
          return { ...o, added };
        });
        if (!cancelled.current.delete(id)) reportError(err);
        return false;
      } finally {
        setInflight((n) => n - 1);
      }
    },
    [api, ctx.school.id, yearId, reportError],
  );

  const move = useCallback(
    async (moves: EntryMove[]): Promise<boolean> => {
      const recs = moves.map((to): [string, MovedRec] => [to.entryId, { to, settled: false }]);
      // A lesson moved or edited again while this was saving keeps its newer overlay.
      const settle = (keep: (to: EntryMove) => boolean) =>
        setOverlay((o) => {
          const moved = new Map(o.moved);
          for (const [id, rec] of recs) {
            if (moved.get(id) !== rec) continue;
            if (keep(rec.to)) moved.set(id, { ...rec, settled: true });
            else moved.delete(id);
          }
          return { ...o, moved };
        });
      setOverlay((o) => ({ ...o, moved: new Map([...o.moved, ...recs]) }));
      setInflight((n) => n + 1);
      try {
        await api.moveEntries({ schoolId: ctx.school.id, yearId, moves });
        // Once the server copy has left its old place, it is the newest word on where the lesson is.
        settle((to) => serverRef.current.some((e) => e.id === to.entryId && e.day === to.from.day && e.period === to.from.period));
        return true;
      } catch (err) {
        settle(() => false);
        reportError(err);
        return false;
      } finally {
        setInflight((n) => n - 1);
      }
    },
    [api, ctx.school.id, yearId, reportError],
  );

  const remove = useCallback(
    async (id: string): Promise<boolean> => {
      const pendingAdd = overlayRef.current.added.get(id);
      if (pendingAdd && !pendingAdd.settled && id.startsWith('tmp-')) {
        cancelled.current.add(id);
        setOverlay((o) => {
          const added = new Map(o.added);
          added.delete(id);
          return { ...o, added };
        });
        return true;
      }
      const targetId = pendingAdd?.serverId ?? id;
      const server = serverRef.current.find((e) => e.id === targetId);
      const twin = server && sameSlotKey(server);
      const rec: RemovedRec = { settled: false };
      setOverlay((o) => {
        const added = new Map(o.added);
        added.delete(id);
        if (twin) for (const [k, v] of o.added) if (!v.settled && k.startsWith('tmp-') && sameSlotKey(v.entry) === twin) added.delete(k);
        return { ...o, added, removed: new Map(o.removed).set(targetId, rec) };
      });
      setInflight((n) => n + 1);
      try {
        await api.deleteEntry({ schoolId: ctx.school.id, yearId, entryId: targetId });
        setOverlay((o) => (o.removed.get(targetId) === rec ? { ...o, removed: new Map(o.removed).set(targetId, { settled: true }) } : o));
        return true;
      } catch (err) {
        setOverlay((o) => {
          if (o.removed.get(targetId) !== rec) return o;
          const removed = new Map(o.removed);
          removed.delete(targetId);
          return { ...o, removed };
        });
        reportError(err);
        return false;
      } finally {
        setInflight((n) => n - 1);
      }
    },
    [api, ctx.school.id, yearId, reportError],
  );

  return { ctx, entries, save, move, remove, pending: inflight > 0 };
}
