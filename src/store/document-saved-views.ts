/**
 * Shared views and sequences kept in the analysis document (#384, ADR-0007 clause 3).
 *
 * `documentSavedViews(source)` is the adapter that lets `savedViewStore` keep its shared and locked views and its
 * sequences in `Analysis.savedViews` and `Analysis.viewSequences`, so a lock travels in the mailed file. It sits
 * at the seam that was already there: `savedViewStore({ shared, sequences })` takes providers, and these are two.
 * Personal views stay in the owner's provider and never enter the document.
 *
 * Each is a `VersionedCollection` over the document, so every write is checked against the version the writer read
 * (ADR-0011 clause 6, #290). The version is the document's: a source that versions (`versionedAnalysisSource`, or a
 * host's own port) says it, and a write is made against it, so a stale one rejects with the source's `WriteConflict`.
 * A document changes for many reasons, so a conflict in which nobody touched these views is retried on the fresh
 * document rather than shown: nothing of anyone's is lost by that, because the field being written is unchanged.
 * A source that does not version has one constant version, and its own serialised `update` orders the writes.
 *
 * The capabilities are the source's: a frozen source (a standalone page, `canUpdate: false`) reports every write
 * refused, with the reason the affordance layer gives, and still lists what the document carries.
 */
import { DEFAULT_CAPABILITIES, type DataProvider } from '@zodal/store';

import type { Analysis } from '../core/schema/analysis.js';
import type { SavedView, ViewSequence } from '../core/saved-views.js';
import { capabilitiesOf, READ_ONLY_CAPABILITIES, type AnalysisSource } from './index.js';
import { isVersioned, markVersioned, WriteConflict, type VersionedAnalysisSource, type VersionedCollection } from './versioned-source.js';

/** The two collections the document carries. */
export interface DocumentSavedViews {
  shared: VersionedCollection<SavedView>;
  sequences: VersionedCollection<ViewSequence>;
}

/** How many times a write is retried against what a conflict says the document now is. */
const RETRIES = 3;

/**
 * The shared views and the sequences of `source`'s document, for `savedViewStore({ shared, sequences })`.
 *
 * Over a source that versions (`versionedAnalysisSource`, or a host's own port) the collections are versioned too, and
 * a write is checked against the version its writer read. Over one that does not, they are plain providers, written
 * one at a time in this page, and `savedViewStore` versions them as it does any plain provider (`asVersioned`, which
 * refuses a source other pages also write: that one must version itself).
 */
export function documentSavedViews(source: VersionedAnalysisSource): DocumentSavedViews;
export function documentSavedViews(source: AnalysisSource): { shared: DataProvider<SavedView>; sequences: DataProvider<ViewSequence> };
export function documentSavedViews(source: AnalysisSource): { shared: DataProvider<SavedView>; sequences: DataProvider<ViewSequence> } {
  return {
    shared: documentCollection<SavedView>(source, 'savedViews'),
    sequences: documentCollection<ViewSequence>(source, 'viewSequences'),
  };
}

type Field = 'savedViews' | 'viewSequences';

function documentCollection<T extends { id: string }>(source: AnalysisSource, field: Field): VersionedCollection<T> {
  const versioned = isVersioned(source);
  const copy = (x: T): T => structuredClone(x);
  const recordsOf = (analysis: Analysis) => ((analysis[field] ?? []) as unknown as T[]);
  const missing = (id: string) => new Error(`no record "${id}" is kept in this document.`);
  const found = (held: readonly T[], id: string) => held.find((x) => x.id === id) ?? (() => { throw missing(id); })();
  const replace = (held: readonly T[], id: string, data: Partial<T>) => held.map((x) => (x.id === id ? { ...x, ...data, id } : x));
  let documentId: Promise<string> | undefined;
  const idOf = () => (documentId ??= source.getList({}).then((l) => l.data[0]!.id));

  /** The document and the version it is at, from one read, so the two always belong together. */
  const read = async (): Promise<{ id: string; analysis: Analysis; version: number }> => {
    const id = await idOf();
    if (isVersioned(source)) {
      const { item, version } = await source.getVersioned(id);
      return { id, analysis: item, version };
    }
    return { id, analysis: await source.getOne(id), version: 0 };
  };

  /** Plain sources: one operation at a time, so two writes of this page never read the same list. */
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <R>(op: () => Promise<R>): Promise<R> => {
    const step = queue.then(op, op);
    queue = step.catch(() => undefined);
    return step;
  };

  /**
   * Apply `change` to the records and store them. `expected` is the version a checked writer read; an unchecked one
   * is held to whatever it reads. A conflict is the document having moved: when nobody touched these records (the
   * conflict says which fields moved) the change is made again on the document the conflict carries and written
   * against its version, because nothing of anyone's can be lost by that. When these records moved too, a checked
   * writer is told (the conflict, worded for the views), and an unchecked one writes on the new state.
   */
  const run = async <R>(change: (held: T[]) => { result: R; next: T[] }, expected?: number): Promise<{ result: R; version: number }> => {
    let { id, analysis, version } = await read();
    let want = expected ?? version;
    let held = recordsOf(analysis);
    for (let attempt = 0; ; attempt += 1) {
      const { result, next } = change(held);
      const data = { [field]: next } as Partial<Analysis>;
      if (!isVersioned(source)) { await source.update!(id, data); return { result, version: 0 }; }
      try {
        return { result, version: (await source.updateIfVersion(id, data, want)).version };
      } catch (e) {
        if (!(e instanceof WriteConflict) || e.current === undefined || attempt >= RETRIES) throw e;
        const untouched = !e.theirChanges.includes(field) && !e.incomplete;
        if (!untouched && expected !== undefined) {
          throw new WriteConflict<Analysis>({ ...e, what: 'the views kept in this document' });
        }
        held = recordsOf(e.current as Analysis);
        want = e.actualVersion;
      }
    }
  };
  const write = <R>(change: (held: T[]) => { result: R; next: T[] }, expected?: number) =>
    versioned ? run(change, expected) : serial(() => run(change));

  const updateOne = (id: string, data: Partial<T>) => (held: T[]) => {
    found(held, id);
    const next = replace(held, id, data);
    return { result: copy(found(next, id)), next };
  };
  const removeOne = (id: string) => (held: T[]) => { found(held, id); return { result: undefined, next: held.filter((x) => x.id !== id) }; };
  const removeMany = (ids: readonly string[]) => (held: T[]) => ({ result: undefined, next: held.filter((x) => !ids.includes(x.id)) });

  const provider: VersionedCollection<T> = {
    getList: async () => { const { analysis } = await read(); const held = recordsOf(analysis); return { data: held.map(copy), total: held.length }; },
    getOne: async (id) => copy(found(recordsOf((await read()).analysis), id)),
    create: async (data) => (await write((held) => {
      const item = data as T;
      if (!item.id || held.some((x) => x.id === item.id)) throw new Error(`a record needs an id of its own; "${String(item.id)}" is not one.`);
      return { result: copy(item), next: [...held, copy(item)] };
    })).result,
    update: async (id, data) => (await write(updateOne(id, data))).result,
    updateMany: async (ids, data) => (await write((held) => {
      const next = held.map((x) => (ids.includes(x.id) ? { ...x, ...data, id: x.id } : x));
      return { result: next.filter((x) => ids.includes(x.id)).map(copy), next };
    })).result,
    delete: async (id) => void await write(removeOne(id)),
    deleteMany: async (ids) => void await write(removeMany(ids)),
    getVersioned: async (id) => { const { analysis, version } = await read(); return { item: copy(found(recordsOf(analysis), id)), version }; },
    updateIfVersion: async (id, data, expected) => {
      const { result, version } = await write(updateOne(id, data), expected);
      return { item: result, version };
    },
    deleteIfVersion: async (id, expected) => void await write(removeOne(id), expected),
    // Adding or removing a view is an update of the document, so one answer covers all three.
    getCapabilities: () => {
      const { canUpdate } = capabilitiesOf(source);
      return { ...DEFAULT_CAPABILITIES, canCreate: canUpdate, canUpdate, canDelete: canUpdate, canBulkUpdate: canUpdate, canBulkDelete: canUpdate, realtime: false };
    },
  };
  // Only a source that versions makes versioned collections; over any other the store versions them itself.
  return (versioned ? markVersioned(provider) : provider) as VersionedCollection<T>;
}

/**
 * The views a mailed file carries, read-only: what the standalone page reads its shared and locked views and its
 * sequences through (#384). The same collections as `documentSavedViews`, without the write path, which a page that
 * cannot write back to its file has no use for and would carry as bytes (ADR-0017 clause 8). Every write is refused,
 * as `emptyReadOnlyProvider`'s are, and the version is a constant, so it stands where the versioned port is asked.
 */
export function frozenDocumentSavedViews(analysis: Pick<Analysis, 'savedViews' | 'viewSequences'>): DocumentSavedViews {
  const refuse = async (): Promise<never> => { throw new Error('this source is read-only.'); };
  const over = <T extends { id: string }>(held: readonly T[] | undefined): VersionedCollection<T> => {
    const find = (id: string) => (held ?? []).find((x) => x.id === id) ?? (() => { throw new Error(`no record "${id}" is kept in this document.`); })();
    return markVersioned({
      getList: async () => ({ data: (held ?? []).map((x) => structuredClone(x)), total: (held ?? []).length }),
      getOne: async (id: string) => structuredClone(find(id)),
      getVersioned: async (id: string) => ({ item: structuredClone(find(id)), version: 0 }),
      create: refuse, update: refuse, updateMany: refuse, delete: refuse, deleteMany: refuse, updateIfVersion: refuse, deleteIfVersion: refuse,
      getCapabilities: () => ({ ...READ_ONLY_CAPABILITIES }),
    });
  };
  return { shared: over<SavedView>(analysis.savedViews), sequences: over<ViewSequence>(analysis.viewSequences) };
}

