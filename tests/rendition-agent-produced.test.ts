/**
 * `Rendition.agentProduced` (request 24, #404): the optional marker that a source record was written
 * by the producing agent. Absent means not marked, never defaulted; added to schema version 4 by the
 * same registered no-op step as the page and fragment selectors.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';

import { Analysis, SCHEMA_VERSION, validateAnalysis } from '../src/core/schema/analysis.js';
import { Rendition } from '../src/core/schema/evidence.js';
import { migrate } from '../src/core/migrations.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const ajv = new Ajv2020({ strict: true, allErrors: true }).compile(readJson(`schema/comparanda.v${SCHEMA_VERSION}.json`));

const base = { id: 'r1', originalLocator: 'file:a', originalSha256: 'ab', normaliserId: 'nfc-v1' };

/** The messy fixture with `patch` merged into its first rendition. */
function withRendition(patch: Record<string, unknown>) {
  const doc = readJson('examples/relocation.json');
  const found = (function find(node: any): any {
    if (node && typeof node === 'object') {
      if (node.id === 'r-berlin-rent' && 'originalSha256' in node) return node;
      for (const v of Object.values(node)) { const r = find(v); if (r) return r; }
    }
    return undefined;
  })(doc);
  Object.assign(found, patch);
  return doc;
}

describe('the field', () => {
  it('is absent unless given, and is kept as given (an empty list is a marking with no stated reason)', () => {
    expect('agentProduced' in Rendition.parse(base)).toBe(false);
    expect(Rendition.parse({ ...base, agentProduced: { reasons: ['summary written by the agent'] } }).agentProduced)
      .toEqual({ reasons: ['summary written by the agent'] });
    expect(Rendition.parse({ ...base, agentProduced: { reasons: [] } }).agentProduced).toEqual({ reasons: [] });
  });

  it('refuses what is not {reasons: string[]}, in both validators', () => {
    for (const bad of [true, 'yes', [], { reasons: 'x' }, { reasons: [1] }, { reasons: ['x'], by: 'a' }, {}]) {
      expect(Rendition.safeParse({ ...base, agentProduced: bad }).success, JSON.stringify(bad)).toBe(false);
      expect(ajv(withRendition({ agentProduced: bad })), JSON.stringify(bad)).toBe(false);
    }
  });

  it('is exercised by the messy fixture (marked on one rendition, absent on the others), which validates and round-trips', () => {
    const doc = readJson('examples/relocation.json');
    const renditions = Analysis.parse(doc).renditions;
    expect(renditions.some((r) => r.agentProduced)).toBe(true);
    expect(renditions.some((r) => !('agentProduced' in r))).toBe(true);
    expect(validateAnalysis(doc).ok).toBe(true);
    expect(ajv(doc)).toBe(true);
    const parsed = Analysis.parse(doc);
    expect(Analysis.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
  });

  it('leaves a version-3 document valid and unchanged by the step', () => {
    const v3 = readJson('tests/fixtures/languages.v3.json');
    expect(JSON.stringify(v3)).not.toContain('agentProduced');
    expect({ ...migrate(v3).document, schemaVersion: 3 }).toEqual(v3);
  });
});
