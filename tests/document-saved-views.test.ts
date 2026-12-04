/**
 * Saved views kept in the analysis document (#384): shared and locked views and sequences travel with it,
 * personal ones never do, and a sequence walks only views the document holds.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';

import { Analysis, SCHEMA_VERSION, validateAnalysis } from '../src/core/schema/analysis.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const relocation = () => readJson('examples/relocation.json');
const ajv = new Ajv2020({ strict: true, allErrors: true }).compile(readJson(`schema/comparanda.v${SCHEMA_VERSION}.json`));
const problemsOf = (doc: unknown) => validateAnalysis(doc).problems.filter((p) => p.ruleId === 'saved-views-resolve');

describe('the fields', () => {
  it('are exercised by the messy fixture (a locked and a shared view, and a sequence over the shared one), valid in both validators, absent elsewhere', () => {
    const a = Analysis.parse(relocation());
    expect(a.savedViews?.map((v) => v.mode)).toEqual(['locked', 'shared']);
    expect(a.viewSequences?.[0]?.steps.map((s) => s.viewId)).toEqual(['v-tour']);
    expect(validateAnalysis(relocation()).ok).toBe(true);
    expect(ajv(relocation())).toBe(true);
    expect(Analysis.parse(readJson('examples/languages.json')).savedViews).toBeUndefined();
  });

  it('survive parse and serialise unchanged, history included', () => {
    const parsed = Analysis.parse(relocation());
    expect(Analysis.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
    expect(parsed.savedViews![0]!.events.map((e) => e.act)).toEqual(['created', 'locked']);
  });

  it('are closed: an unknown key inside a kept view is refused by both validators', () => {
    const doc = relocation();
    doc.savedViews[0].snapshot.grouping.extra = 1;
    expect(ajv(doc)).toBe(false);
    expect(validateAnalysis(doc).ok).toBe(false);
  });
});

describe('the rule', () => {
  it('refuses a personal view in the document', () => {
    const doc = relocation();
    doc.savedViews[0].mode = 'personal';
    const found = problemsOf(doc);
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toMatch(/personal.*never in the document/);
  });

  it('refuses a view that arranges another analysis', () => {
    const doc = relocation();
    doc.savedViews[0].analysisId = 'someone-else';
    expect(problemsOf(doc)[0]!.message).toMatch(/not this one/);
  });

  it('refuses a sequence step naming a view the document does not hold, with its path', () => {
    const doc = relocation();
    doc.viewSequences[0].steps.push({ viewId: 'nowhere' });
    const found = problemsOf(doc);
    expect(found).toHaveLength(1);
    expect(found[0]!.path).toBe('viewSequences[0].steps[1].viewId');
  });

  it('refuses a sequence step over a locked view: a sequence walks shared views only', () => {
    const doc = relocation();
    doc.viewSequences[0].steps.push({ viewId: 'v-flipped' });
    expect(problemsOf(doc)[0]!.message).toMatch(/not a shared view/);
  });

  it('names a duplicate view id', () => {
    const doc = relocation();
    doc.savedViews.push(doc.savedViews[0]);
    expect(validateAnalysis(doc).problems.some((p) => p.ruleId === 'unique-ids' && p.path === 'savedViews')).toBe(true);
  });
});
