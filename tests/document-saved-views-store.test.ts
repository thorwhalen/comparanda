/**
 * `documentSavedViews` (#384): `savedViewStore` keeping its shared and locked views, and its sequences, in the
 * analysis document, so a lock travels with the file. Personal views never enter it; a write is checked against the
 * version the writer read; a change elsewhere in the document does not make a views write conflict.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Analysis } from '../src/core/schema/analysis.js';
import { initialViewState, setEncoding } from '../src/core/view-state.js';
import {
  documentSavedViews, frozenDocumentSavedViews, inMemoryAnalysisSource, isVersionedCollection, markVersioned, memoryCollection, savedViewStore, versionedAnalysisSource,
  WriteConflict, type VersionedAnalysisSource,
} from '../src/store/index.js';

const examples = join(dirname(fileURLToPath(import.meta.url)), '..', 'examples');
const relocation = () => Analysis.parse(JSON.parse(readFileSync(join(examples, 'relocation.json'), 'utf8')));
const base = initialViewState(relocation());
const encoded = setEncoding(base, 'missingness');
const ana = { by: 'ana', at: '2026-11-09T10:00:00Z' };
const ben = { by: 'ben', at: '2026-11-09T10:00:01Z' };

/** A store whose shared views and sequences are the document's, over `source`. */
function storeOver(source: VersionedAnalysisSource) {
  const docs = documentSavedViews(source);
  return { docs, store: savedViewStore({ personal: memoryCollection(), shared: docs.shared, sequences: docs.sequences }) };
}
const savedIn = async (source: VersionedAnalysisSource) => (await source.getOne(relocation().id)).savedViews ?? [];

describe('reading', () => {
  it('lists what the document carries: its locked view, its shared one and its sequence', async () => {
    const { store } = storeOver(versionedAnalysisSource(relocation()));
    expect((await store.list(relocation().id, 'anyone')).map((v) => [v.id, v.mode])).toEqual([['v-flipped', 'locked'], ['v-tour', 'shared']]);
    expect((await store.sequences.list(relocation().id)).map((s) => s.id)).toEqual(['q-tour']);
  });

  it('hands out copies: editing one edits nothing stored', async () => {
    const { store } = storeOver(versionedAnalysisSource(relocation()));
    (await store.get('v-tour', 'x'))!.name = 'changed';
    expect((await store.get('v-tour', 'x'))!.name).toBe('Start here');
  });
});

describe('writing', () => {
  it('a lock and an unlock are written into the document, recorded as acts', async () => {
    const source = versionedAnalysisSource(relocation());
    const { store } = storeOver(source);
    await store.lock('v-tour', ana);
    expect((await savedIn(source)).find((v) => v.id === 'v-tour')).toMatchObject({ mode: 'locked' });
    await store.unlock('v-tour', ana);
    expect((await savedIn(source)).find((v) => v.id === 'v-tour')).toMatchObject({ mode: 'shared' });
    expect((await savedIn(source)).find((v) => v.id === 'v-tour')!.events.map((e) => e.act)).toEqual(['created', 'locked', 'unlocked']);
  });

  it('a new shared view lands in the document, a personal one never does', async () => {
    const source = versionedAnalysisSource(relocation());
    const { store } = storeOver(source);
    const shared = await store.create(base, { analysisId: relocation().id, name: 'Mine, for all', mode: 'shared', ...ana });
    const personal = await store.create(base, { analysisId: relocation().id, name: 'Only mine', ...ana });
    const ids = (await savedIn(source)).map((v) => v.id);
    expect(ids).toContain(shared.id);
    expect(ids).not.toContain(personal.id);
    expect((await source.getOne(relocation().id)).savedViews!.every((v) => v.mode !== 'personal')).toBe(true);
  });

  it('a write leaves the rest of the document as it was', async () => {
    const source = versionedAnalysisSource(relocation());
    const { store } = storeOver(source);
    await store.lock('v-tour', ana);
    const after = await source.getOne(relocation().id);
    expect({ ...after, savedViews: undefined }).toEqual({ ...relocation(), savedViews: undefined });
  });

  it('a stale checked write is a conflict, and writes nothing', async () => {
    const source = versionedAnalysisSource(relocation());
    const { docs } = storeOver(source);
    const read = await docs.shared.getVersioned('v-tour');
    await docs.shared.update('v-tour', { name: 'moved on' });
    await expect(docs.shared.updateIfVersion('v-tour', { name: 'stale' }, read.version)).rejects.toBeInstanceOf(WriteConflict);
    expect((await docs.shared.getOne('v-tour')).name).toBe('moved on');
  });

  it('two clients racing a lock and an update: one is told, never shared-and-updated with the lock gone', async () => {
    const source = versionedAnalysisSource(relocation());
    const a = storeOver(source).store;
    const b = storeOver(source).store;
    const results = await Promise.allSettled([a.lock('v-tour', ana), b.update('v-tour', encoded, ben)]);
    const after = (await a.get('v-tour', 'ana'))!;
    if (results[0]!.status === 'fulfilled') expect(after.mode).toBe('locked');
    expect(results.filter((r) => r.status === 'fulfilled').length).toBeGreaterThanOrEqual(1);
    expect(after.mode === 'locked' || after.snapshot.encoding === 'missingness').toBe(true);
  });
});

describe('writers that overlap (review of #399)', () => {
  it('two writes to different views, started together, both land: neither is lost', async () => {
    const source = versionedAnalysisSource(relocation());
    const { docs } = storeOver(source);
    await Promise.all([docs.shared.update('v-tour', { name: 'A' }), docs.shared.update('v-flipped', { name: 'B' })]);
    expect((await docs.shared.getOne('v-tour')).name).toBe('A');
    expect((await docs.shared.getOne('v-flipped')).name).toBe('B');
  });

  it('two creates started together both land', async () => {
    const source = versionedAnalysisSource(relocation());
    const { docs } = storeOver(source);
    const mk = (id: string) => ({ ...structuredClone(relocation().savedViews![1]!), id });
    await Promise.all([docs.shared.create(mk('n1')), docs.shared.create(mk('n2'))]);
    expect((await docs.shared.getList({})).data.map((v) => v.id).sort()).toEqual(['n1', 'n2', 'v-flipped', 'v-tour']);
  });

  it('a checked write survives an edit made elsewhere in the document since it was read, and that edit survives it', async () => {
    const source = versionedAnalysisSource(relocation());
    const { docs } = storeOver(source);
    const read = await docs.shared.getVersioned('v-tour');
    await source.update!(relocation().id, { title: 'edited elsewhere' });
    const wrote = await docs.shared.updateIfVersion('v-tour', { name: 'renamed' }, read.version);
    expect(wrote.item.name).toBe('renamed');
    const doc = await source.getOne(relocation().id);
    expect(doc.title).toBe('edited elsewhere');
    expect(doc.savedViews!.find((v) => v.id === 'v-tour')!.name).toBe('renamed');
  });

  it('a checked write over a view that moved in the meantime is told, in words about the views, and writes nothing', async () => {
    const source = versionedAnalysisSource(relocation());
    const { docs } = storeOver(source);
    const read = await docs.shared.getVersioned('v-tour');
    await docs.shared.update('v-tour', { name: 'theirs' });
    const lost = await docs.shared.updateIfVersion('v-tour', { name: 'mine' }, read.version).catch((e: unknown) => e);
    expect(lost).toBeInstanceOf(WriteConflict);
    expect((lost as Error).message).toMatch(/the views kept in this document/);
    expect((lost as Error).message).not.toMatch(/removed/);
    expect((await docs.shared.getOne('v-tour')).name).toBe('theirs');
  });

  it('the version a checked write returns is its own, and a write made at it goes through', async () => {
    const source = versionedAnalysisSource(relocation());
    const { docs } = storeOver(source);
    const read = await docs.shared.getVersioned('v-tour');
    const first = await docs.shared.updateIfVersion('v-tour', { name: 'one' }, read.version);
    const second = await docs.shared.updateIfVersion('v-tour', { name: 'two' }, first.version);
    expect(second.item.name).toBe('two');
  });
});

describe('over a source that does not version', () => {
  it('the collections are plain, written one at a time, and the store versions them', async () => {
    const source = inMemoryAnalysisSource(relocation());
    const docs = documentSavedViews(source);
    expect(isVersionedCollection(docs.shared)).toBe(false);
    const mk = (id: string) => ({ ...structuredClone(relocation().savedViews![1]!), id });
    await Promise.all([docs.shared.create(mk('n1')), docs.shared.create(mk('n2'))]);
    expect((await source.getOne(relocation().id)).savedViews!.map((v) => v.id).sort()).toEqual(['n1', 'n2', 'v-flipped', 'v-tour']);
  });
});

describe('a change elsewhere in the document', () => {
  it('does not make an unchecked views write conflict: it is retried on the fresh document', async () => {
    const real = versionedAnalysisSource(relocation());
    let spoiled = 0;
    const flaky = markVersioned({
      ...real,
      updateIfVersion: async (id: string, data: Partial<Analysis>, version: number) => {
        if (spoiled++ === 0) {
          await real.update(id, { title: 'edited elsewhere' });
          return real.updateIfVersion(id, data, version);
        }
        return real.updateIfVersion(id, data, version);
      },
    }) as VersionedAnalysisSource;
    const docs = documentSavedViews(flaky);
    await docs.shared.update('v-tour', { name: 'renamed' });
    expect((await real.getOne(relocation().id)).title).toBe('edited elsewhere');
    expect((await docs.shared.getOne('v-tour')).name).toBe('renamed');
  });
});

describe('the views a mailed file carries (the standalone page)', () => {
  it.each([
    ['a frozen source, through the adapter', () => documentSavedViews(inMemoryAnalysisSource(relocation(), { canUpdate: false }))],
    ['the standalone page\'s read-only collections', () => frozenDocumentSavedViews(relocation())],
  ])('lists the document\'s views and refuses every write, with nothing changed: %s', async (_how, make) => {
    const docs = make();
    expect((await docs.shared.getList({})).total).toBe(2);
    expect(docs.shared.getCapabilities!()).toMatchObject({ canUpdate: false });
    const store = savedViewStore({ personal: memoryCollection(), shared: docs.shared, sequences: docs.sequences });
    expect(store.affordances((await store.get('v-tour', 'x'))!, 'ana').lock.enabled).toBe(false);
    await expect(store.lock('v-tour', ana)).rejects.toThrow();
    expect((await store.get('v-tour', 'x'))!.mode).toBe('shared');
  });
});
