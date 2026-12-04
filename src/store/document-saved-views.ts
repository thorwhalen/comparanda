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
import { isVersioned, markVersioned, WriteConflict, type VersionedCollection } from './versioned-source.js';

/** The two collections the document carries. */
export interface DocumentSavedViews {
  shared: VersionedCollection<SavedView>;
  sequences: VersionedCollection<ViewSequence>;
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

/** How many times a write is retried when the only change since it was read was elsewhere in the document. */
const RETRIES = 3;

export function documentSavedViews(source: AnalysisSource): DocumentSavedViews {
  return {
    shared: documentCollection<SavedView>(source, 'savedViews'),
    sequences: documentCollection<ViewSequence>(source, 'viewSequences'),
  };
}

function documentCollection<T extends { id: string }>(
  source: AnalysisSource, field: 'savedViews' | 'viewSequences',
): VersionedCollection<T> {
  const missing = (id: string) => new Error(`no record "${id}" is kept in this document.`);
  const copy = (x: T): T => structuredClone(x);
  /** The document as it stands, its records of this collection, and the version they were read at. */
  const read = async () => {
    const analysis = (await source.getList({})).data[0]!;
    const held = ((analysis[field] ?? []) as unknown as T[]);
    const version = isVersioned(source) ? (await source.getVersioned(analysis.id)).version : 0;
    return { analysis, held, version };
  };
  /** Store `next` as the field, against `version` when the source checks versions. */
  const write = (analysis: Analysis, next: T[], version: number) => {
    const data = { [field]: next } as Partial<Analysis>;
    return isVersioned(source) ? source.updateIfVersion(analysis.id, data, version) : source.update(analysis.id, data);
  };
  /**
   * Apply `change` to the records as they stand and store the result. Unchecked callers get the latest document each
   * time; a checked one (`expected`) is held to the version it read.
   */
  const run = async <R>(change: (held: T[]) => { result: R; next: T[] }, expected?: number): Promise<R> => {
    for (let attempt = 0; ; attempt += 1) {
      const { analysis, held, version } = await read();
      if (expected !== undefined && version !== expected) {
        throw staleError(analysis.id, expected, version);
      }
      const { result, next } = change(held);
      try {
        await write(analysis, next, version);
        return result;
      } catch (e) {
        // Retried only for a write nobody's change to these records could have raced.
        const elsewhere = e instanceof WriteConflict && !e.theirChanges.includes(field) && !e.incomplete;
        if (!elsewhere || expected !== undefined || attempt >= RETRIES) throw e;
      }
    }
  };
  const staleError = (id: string, expected: number, actual: number) => new WriteConflict<Analysis>({
    id, expectedVersion: expected, actualVersion: actual, current: undefined, attempted: {}, theirChanges: [], yourChanges: [field],
    what: 'the views kept in this document',
  });
  const found = (held: T[], id: string) => held.find((x) => x.id === id) ?? (() => { throw missing(id); })();
  const replace = (held: T[], id: string, data: Partial<T>) => held.map((x) => (x.id === id ? { ...x, ...data, id } : x));

  const provider: VersionedCollection<T> = {
    getList: async () => { const { held } = await read(); return { data: held.map(copy), total: held.length }; },
    getOne: async (id) => copy(found((await read()).held, id)),
    create: (data) => run((held) => {
      const item = data as T;
      if (!item.id || held.some((x) => x.id === item.id)) throw new Error(`a record needs an id of its own; "${String(item.id)}" is not one.`);
      return { result: copy(item), next: [...held, copy(item)] };
    }),
    update: (id, data) => run((held) => {
      found(held, id);
      const next = replace(held, id, data);
      return { result: copy(found(next, id)), next };
    }),
    updateMany: async (ids, data) => { const out: T[] = []; for (const id of ids) out.push(await provider.update(id, data)); return out; },
    delete: (id) => run((held) => { found(held, id); return { result: undefined, next: held.filter((x) => x.id !== id) }; }),
    deleteMany: async (ids) => { for (const id of ids) await provider.delete(id); },
    getVersioned: async (id) => { const { held, version } = await read(); return { item: copy(found(held, id)), version }; },
    updateIfVersion: async (id, data, expected) => ({
      item: await run((held) => { found(held, id); const next = replace(held, id, data); return { result: copy(found(next, id)), next }; }, expected),
      version: (await read()).version,
    }),
    deleteIfVersion: (id, expected) => run((held) => { found(held, id); return { result: undefined, next: held.filter((x) => x.id !== id) }; }, expected),
    // Adding or removing a view is an update of the document, so one answer covers all three.
    getCapabilities: () => {
      const { canUpdate } = capabilitiesOf(source);
      return { ...DEFAULT_CAPABILITIES, canCreate: canUpdate, canUpdate, canDelete: canUpdate, canBulkUpdate: canUpdate, canBulkDelete: canUpdate, realtime: false };
    },
  };
  return markVersioned(provider as VersionedCollection<T> & DataProvider<T>);
}
