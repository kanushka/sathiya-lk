// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { newClashes, paths, withTeacherIds, type Clash, type Conflict, type Entry, type EntryDraft, type PeriodTemplate, type SchoolClass, type SchoolContext, type Year } from '@sathiya/core';
import { FieldValue, type DocumentSnapshot, type Transaction } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/logger';
import { HttpsError } from 'firebase-functions/v2/https';
import { db } from './admin';
import { PartialWrite, writeInChunks } from './applyWrites';
import { assertChecked, fingerprint } from './fingerprint';
import { fail, invalid } from './guards';
import { loadContext, loadEntries } from './loadContext';
import { runTx } from './tx';
import { acquireLease, assertNotApplying, releaseLease } from './yearBusy';

// The one owner of the draft write protocol (docs/adr/0005-draft-write-protocol.md). Callables decide what changes; the reads,
// the auto-fill lease, the locks, the clash check, the preview token and the writes happen here.

const MAX_WRITES = 450;
// Firestore caps array-contains-any at 30 values.
const IN_LIMIT = 30;
const YEAR_LOCK = 'all';

// Functions-only collection (not in core paths); clients have no access.
const slotLock = (sid: string, yid: string, key: string): string => `${paths.years(sid)}/${yid}/slotLocks/${key}`;

export interface DraftYear { year: Year; entries: Entry[] }
/** Years are latest first. */
export interface Draft { ctx: SchoolContext; years: DraftYear[] }

/** `latest` is the year being edited, `open` adds the published year when it is a different one. */
export type YearChoice = 'latest' | 'open' | 'all' | { id: string };

export interface DraftOptions {
  sid: string;
  year: YearChoice;
  /** For a change to a few lessons: reads only these and the lessons they could clash with, and locks only their slots. */
  touching?: { lessons: EntryDraft[]; entryIds: string[] };
  dryRun?: boolean;
  /** The token of the dry run the admin saw, as sent. Undefined skips the comparison, so a callable that requires it must refuse that itself. */
  checked?: unknown;
}

type Patch<T> = { id: string } & { [K in keyof Omit<T, 'id'>]?: T[K] | null };

export interface DraftChange<S> {
  summary: S;
  /** `save` holds whole lessons, new or changed. */
  years?: Array<{ id: string; save?: Entry[]; remove?: string[] }>;
  /** In a patch, null removes the field. */
  setup?: {
    classes?: Array<Patch<SchoolClass>>;
    templates?: Array<Patch<PeriodTemplate>>;
    remove?: Array<{ kind: 'subject' | 'class' | 'template' | 'grade'; id: string }>;
  };
  /** More of what the admin was shown, for the preview token. The summary and the changes are always part of it. */
  basis?: unknown;
  /** Throws the caller's own refusal. Runs on a save, never on a dry run. */
  refuse?: (clashes: Clash[]) => void;
  /** Extra reads and side effects once every check has passed. Returns the extra writes. */
  onSave?: (tx: Transaction) => Promise<() => void>;
}

export interface DraftResult<S> { summary: S; clashes: Clash[]; checked: string }

const SETUP_PATHS = { subject: paths.subjects, class: paths.classes, template: paths.templates, grade: paths.grades };

const toYear = (d: DocumentSnapshot): Year => ({ ...(d.data() as Omit<Year, 'id'>), id: d.id });

async function chooseYears(tx: Transaction, sid: string, choice: YearChoice): Promise<DocumentSnapshot[]> {
  if (typeof choice === 'object') {
    const year = await tx.get(db.doc(`${paths.years(sid)}/${choice.id}`));
    if (!year.exists) invalid('Unknown year');
    return [year];
  }
  const label = (d: DocumentSnapshot) => String(d.get('label') ?? '');
  const all = (await tx.get(db.collection(paths.years(sid)))).docs.sort((a, b) => label(b).localeCompare(label(a), 'en', { numeric: true }));
  if (choice === 'all') return all;
  if (choice === 'latest') return all.slice(0, 1);
  const activeId = (await tx.get(db.doc(paths.school(sid)))).get('activeYearId') as string | undefined;
  return all.filter((y, i) => i === 0 || (y.id === activeId && y.get('status') === 'published'));
}

const slotKeys = (e: EntryDraft): string[] => [...withTeacherIds(e).teacherIds.map((t) => `${e.day}_t_${t}`), ...e.classIds.map((c) => `${e.day}_c_${c}`)];

// Every clash shares a (day, teacher) or (day, class), so competing one-lesson changes meet at these lock docs.
async function readTouched(tx: Transaction, sid: string, yid: string, touching: NonNullable<DraftOptions['touching']>): Promise<{ entries: Entry[]; keys: string[] }> {
  const col = db.collection(paths.entries(sid, yid));
  const toEntry = (d: DocumentSnapshot): Entry => ({ ...(d.data() as Omit<Entry, 'id'>), id: d.id });
  const named = touching.entryIds.length > 0 ? await tx.getAll(...touching.entryIds.map((id) => col.doc(id))) : [];
  const found = new Map(named.filter((d) => d.exists).map((d) => [d.id, toEntry(d)]));
  const keys = [...new Set([...found.values(), ...touching.lessons].flatMap(slotKeys))].sort();
  if (keys.length > 0) await tx.getAll(...keys.map((k) => db.doc(slotLock(sid, yid, k))));
  for (const lesson of touching.lessons) {
    const sameDay = col.where('day', '==', lesson.day);
    for (const [field, ids] of [['teacherIds', withTeacherIds(lesson).teacherIds], ['classIds', lesson.classIds]] as const) {
      for (let i = 0; i < ids.length; i += IN_LIMIT) {
        for (const d of (await tx.get(sameDay.where(field, 'array-contains-any', ids.slice(i, i + IN_LIMIT)))).docs) found.set(d.id, toEntry(d));
      }
    }
  }
  return { entries: [...found.values()], keys };
}

function patched<T extends { id: string }>(items: T[], patches: Array<Patch<T>> = []): T[] {
  const byId = new Map(patches.map((p) => [p.id, p]));
  return items.map((item) => {
    const patch = byId.get(item.id);
    return patch ? (Object.fromEntries(Object.entries({ ...item, ...patch }).filter(([, v]) => v !== null)) as T) : item;
  });
}

function setupAfter(ctx: SchoolContext, setup: DraftChange<unknown>['setup']): SchoolContext {
  const gone = (kind: string) => new Set((setup?.remove ?? []).filter((r) => r.kind === kind).map((r) => r.id));
  const [classes, templates] = [gone('class'), gone('template')];
  return {
    ...ctx,
    classes: patched(ctx.classes, setup?.classes).filter((c) => !classes.has(c.id)),
    templates: patched(ctx.templates, setup?.templates).filter((t) => !templates.has(t.id)),
  };
}

function entriesAfter(entries: Entry[], change: { save?: Entry[]; remove?: string[] } | undefined): Entry[] {
  const save = new Map((change?.save ?? []).map((e) => [e.id, e]));
  const remove = new Set(change?.remove);
  return [...entries.filter((e) => !save.has(e.id) && !remove.has(e.id)), ...save.values()];
}

// Names the lesson that is not being saved, which is the one the admin has to look at.
function conflictsOf(clashes: Clash[], saved: Set<string>): Conflict[] {
  return clashes.map(({ kind, id, entryIds: [a, b] }) => ({ kind, id, entryId: saved.has(a) ? b : a }));
}

const patchData = ({ id: _id, ...patch }: { id: string }): Record<string, unknown> =>
  Object.fromEntries(Object.entries(patch).flatMap(([k, v]) => (v === undefined ? [] : [[k, v === null ? FieldValue.delete() : v]])));

/** Changes the draft in one transaction. `decide` can run more than once, so it must not have side effects. */
export async function changeDraft<S>(opts: DraftOptions, decide: (draft: Draft) => DraftChange<S>): Promise<DraftResult<S>> {
  const { sid, touching } = opts;
  return runTx(async (tx) => {
    const [ctx, yearDocs] = await Promise.all([loadContext(sid, tx), chooseYears(tx, sid, opts.year)]);
    const read = await Promise.all(
      yearDocs.map(async (doc) => {
        await tx.get(db.doc(slotLock(sid, doc.id, YEAR_LOCK)));
        const { entries, keys } = touching ? await readTouched(tx, sid, doc.id, touching) : { entries: await loadEntries(sid, doc.id, tx), keys: [YEAR_LOCK] };
        return { doc, year: toYear(doc), entries, keys };
      }),
    );

    const change = decide({ ctx, years: read.map(({ year, entries }) => ({ year, entries })) });
    const years = (change.years ?? []).map((y) => ({ ...y, save: (y.save ?? []).map((e): Entry => ({ ...withTeacherIds(e), id: e.id })), remove: y.remove ?? [] }));
    const after = setupAfter(ctx, change.setup);
    const clashes = read.flatMap(({ year, entries }) => newClashes({ ctx, entries }, { ctx: after, entries: entriesAfter(entries, years.find((y) => y.id === year.id)) }));
    const checked = fingerprint([change.summary, years, change.setup ?? null, clashes, change.basis ?? null]);
    const result = { summary: change.summary, clashes, checked };
    if (opts.dryRun) return result;

    for (const { doc } of read) assertNotApplying(doc);
    change.refuse?.(clashes);
    if (opts.checked !== undefined) assertChecked(opts.checked, checked);
    if (clashes.length > 0) {
      const saved = new Set(years.flatMap((y) => y.save.map((e) => e.id)));
      fail('failed-precondition', 'clash', 'The change clashes with the timetable', { conflicts: conflictsOf(clashes, saved) });
    }
    const { classes = [], templates = [], remove = [] } = change.setup ?? {};
    const writes = years.reduce((n, y) => n + y.save.length + y.remove.length, classes.length + templates.length + remove.length);
    if (writes > MAX_WRITES) fail('failed-precondition', 'template-too-many-moves', 'Too many timetable entries would change in one save', { count: writes });

    const writeExtra = await change.onSave?.(tx);
    if (writes === 0 && !writeExtra) return result;

    for (const c of classes) tx.update(db.doc(`${paths.classes(sid)}/${c.id}`), patchData(c));
    for (const t of templates) tx.update(db.doc(`${paths.templates(sid)}/${t.id}`), patchData(t));
    for (const r of remove) tx.delete(db.doc(`${SETUP_PATHS[r.kind](sid)}/${r.id}`));
    for (const y of years) {
      for (const { id, ...doc } of y.save) tx.set(db.doc(`${paths.entries(sid, y.id)}/${id}`), doc);
      for (const id of y.remove) tx.delete(db.doc(`${paths.entries(sid, y.id)}/${id}`));
    }
    for (const { doc, keys } of read) for (const key of keys) tx.set(db.doc(slotLock(sid, doc.id, key)), { updatedAt: FieldValue.serverTimestamp() });
    writeExtra?.();
    return result;
  });
}

async function loadYear(sid: string, yid: string, assertFree: boolean): Promise<Draft> {
  return db.runTransaction(
    async (tx) => {
      const [[doc], ctx, entries] = await Promise.all([chooseYears(tx, sid, { id: yid }), loadContext(sid, tx), loadEntries(sid, yid, tx)]);
      if (assertFree) assertNotApplying(doc!);
      return { ctx, years: [{ year: toYear(doc!), entries }] };
    },
    { readOnly: true },
  );
}

/** One consistent read of a year, refused while an auto-fill is being saved to it. */
export const readDraft = (sid: string, yid: string): Promise<Draft> => loadYear(sid, yid, true);

/** For changes too big for one transaction: holds the auto-fill lease, so nothing else changes the draft from the read to the last write. */
export async function holdDraft(sid: string, yid: string, decide: (draft: Draft) => HeldChange | Promise<HeldChange>): Promise<{ written: number; deleted: number }> {
  const yearRef = db.doc(`${paths.years(sid)}/${yid}`);
  const lease = await acquireLease(yearRef);
  try {
    const { save, remove } = await decide(await loadYear(sid, yid, false));
    const entries = db.collection(paths.entries(sid, yid));
    return await writeInChunks(
      remove.map((id) => entries.doc(id)),
      save.map(({ id: _id, ...lesson }) => ({ ref: entries.doc(), data: withTeacherIds(lesson) })),
    );
  } catch (e) {
    if (!(e instanceof PartialWrite)) throw e;
    logger.error('A held draft change failed part-way', { written: e.written, deleted: e.deleted, error: e.cause });
    throw new HttpsError('internal', 'Saving the timetable failed part-way', { written: e.written, deleted: e.deleted });
  } finally {
    await releaseLease(yearRef, lease).catch((e) => logger.error('Could not release the auto-fill lease', e));
  }
}

/** `save` holds new lessons; an id on one is ignored. */
export interface HeldChange { save: EntryDraft[]; remove: string[] }
