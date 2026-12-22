/**
 * `PageSelector` and `FragmentSelector` (request 23, #403): two optional selector types in the stored
 * set, added in schema version 4 by a registered no-op step. A document without them stays valid.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';

import { Analysis, SCHEMA_VERSION, validateAnalysis } from '../src/core/schema/analysis.js';
import { FragmentSelector, PageSelector, Selector } from '../src/core/schema/evidence.js';
import { migrate } from '../src/core/migrations.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const ajv = new Ajv2020({ strict: true, allErrors: true }).compile(readJson(`schema/comparanda.v${SCHEMA_VERSION}.json`));

const page = { type: 'PageSelector', index: 3, label: 'iv' };
const fragment = { type: 'FragmentSelector', value: 'page=4', conformsTo: 'https://www.rfc-editor.org/info/rfc3778' };

/** The messy fixture with `selectors` replaced on its first evidence reference. */
function withSelectors(selectors: unknown[]) {
  const parsed = readJson('examples/relocation.json');
  const found = (function find(node: any): any {
    if (node && typeof node === 'object') {
      if (node.id === 'e-ber-rent' && Array.isArray(node.selectors)) return node;
      for (const v of Object.values(node)) { const r = find(v); if (r) return r; }
    }
    return undefined;
  })(parsed);
  found.selectors = selectors;
  return parsed;
}

describe('the selector types', () => {
  it('store an index with its printed label, and a fragment with the syntax it follows', () => {
    expect(PageSelector.parse(page)).toEqual(page);
    expect(FragmentSelector.parse(fragment)).toEqual(fragment);
    expect(Selector.parse(page)).toEqual(page);
    expect(Selector.parse(fragment)).toEqual(fragment);
  });

  it('keep the label as typed: "iv" at index 3, and a numeric label is a string', () => {
    expect(PageSelector.parse({ ...page, label: '217' }).label).toBe('217');
    expect(PageSelector.safeParse({ ...page, label: 217 }).success).toBe(false);
  });

  it('require what makes them meaningful, and refuse extras', () => {
    for (const bad of [{ index: -1 }, { index: 1.5 }, { label: '' }]) expect(PageSelector.safeParse({ ...page, ...bad }).success).toBe(false);
    for (const p of [-1, 0.5]) expect(Selector.safeParse({ type: 'PageRegionSelector', page: p }).success).toBe(false);
    expect(PageSelector.safeParse({ type: 'PageSelector', index: 3 }).success).toBe(false);
    expect(PageSelector.safeParse({ type: 'PageSelector', label: 'iv' }).success).toBe(false);
    expect(PageSelector.safeParse({ ...page, rect: { x: 0, y: 0, w: 1, h: 1 } }).success).toBe(false);
    expect(FragmentSelector.safeParse({ type: 'FragmentSelector' }).success).toBe(false);
    expect(FragmentSelector.safeParse({ ...fragment, contentHash: 'x' }).success).toBe(false);
  });

  it('take a fragment without conformsTo (the W3C model makes it optional)', () => {
    expect(FragmentSelector.parse({ type: 'FragmentSelector', value: 't=10,20' }).conformsTo).toBeUndefined();
  });
});

describe('in a document', () => {
  it('are exercised by the messy fixture, which validates in both validators and round-trips', () => {
    const doc = readJson('examples/relocation.json');
    const text = JSON.stringify(doc);
    expect(text).toContain('"PageSelector"');
    expect(text).toContain('"FragmentSelector"');
    expect(validateAnalysis(doc).ok).toBe(true);
    expect(ajv(doc)).toBe(true);
    const parsed = Analysis.parse(doc);
    expect(Analysis.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
  });

  it('are refused in malformed form by the JSON Schema artifact too', () => {
    for (const bad of [{ type: 'PageSelector', index: 3 }, { type: 'FragmentSelector', value: 4 }, { ...page, index: 'three' }, { ...page, index: -1 }, { ...page, index: 0.5 }, { ...page, label: '' }]) {
      expect(ajv(withSelectors([bad])), JSON.stringify(bad)).toBe(false);
      expect(validateAnalysis(withSelectors([bad])).ok, JSON.stringify(bad)).toBe(false);
    }
  });

  it('keep a document that has neither valid, and a version-3 document reaches the current version unchanged', () => {
    expect(ajv(withSelectors([{ type: 'TextQuoteSelector', exact: 'x' }]))).toBe(true);
    const v3 = readJson('tests/fixtures/languages.v3.json');
    expect(v3.schemaVersion).toBe(3);
    const r = migrate(v3);
    expect(r.path).toEqual([3, 4, 5]);
    expect({ ...r.document, schemaVersion: 3 }).toEqual(v3);
    expect(validateAnalysis(r.document).ok).toBe(true);
  });
});
