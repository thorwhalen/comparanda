/**
 * `Assertion.dependsOn` (request 21, #390): which other criteria could change this cell's level.
 *
 * Optional with no default (absent means not asked, `[]` means asked and none), additive, and checked
 * referentially: each id names a criterion of the same analysis, never the cell's own.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';

import { Analysis, SCHEMA_VERSION, validateAnalysis } from '../src/core/schema/analysis.js';
import { Assertion } from '../src/core/schema/values.js';
import { redactForViewer } from '../src/core/schema/redaction.js';
import { criteriaRevisionProblems } from '../src/core/criteria-revision.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const relocation = () => readJson('examples/relocation.json');
const artifact = readJson(`schema/comparanda.v${SCHEMA_VERSION}.json`);
const ajv = new Ajv2020({ strict: true, allErrors: true }).compile(artifact);

/** The messy fixture with `dependsOn` set on the first assertion of its first cell (criterion `rent`). */
function withDependsOn(value: unknown) {
  const doc = relocation();
  doc.cells[0].assertions[0].dependsOn = value;
  return doc;
}
const problemsOf = (doc: unknown) => validateAnalysis(doc).problems.filter((p) => p.ruleId === 'depends-on-resolves');

describe('the field', () => {
  it('is exercised by the messy fixture, present and empty, and the fixture validates', () => {
    const lists = Analysis.parse(relocation()).cells.flatMap((c) => c.assertions.map((a) => a.dependsOn));
    expect(lists.some((l) => l && l.length > 0)).toBe(true);
    expect(lists.some((l) => l?.length === 0), '[] means asked, none: kept, not dropped').toBe(true);
    expect(lists.some((l) => l === undefined), 'absent stays absent').toBe(true);
    expect(validateAnalysis(relocation()).ok).toBe(true);
    expect(ajv(relocation())).toBe(true);
  });

  it('survives parse and serialise without being defaulted', () => {
    const base = { id: 'a1', authorId: 'ana', at: 't', value: 1 };
    expect('dependsOn' in Assertion.parse(base)).toBe(false);
    expect(Assertion.parse({ ...base, dependsOn: [] }).dependsOn).toEqual([]);
    const parsed = Analysis.parse(relocation());
    expect(Analysis.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
  });

  it('refuses what is not a list of ids, in both validators', () => {
    for (const bad of ['income-tax', 3, [1], [null], { 0: 'x' }]) {
      expect(Assertion.safeParse({ id: 'a', authorId: 'b', at: 't', value: 1, dependsOn: bad }).success, JSON.stringify(bad)).toBe(false);
      expect(ajv(withDependsOn(bad)), JSON.stringify(bad)).toBe(false);
      expect(validateAnalysis(withDependsOn(bad)).ok, JSON.stringify(bad)).toBe(false);
    }
  });

  it('is described in the artifact, wherever an assertion appears', () => {
    const text = JSON.stringify(artifact);
    expect(text.match(/Other criteria whose assessment could change this cell/g)!.length).toBe(JSON.stringify(artifact).match(/"dependsOn":/g)!.length);
  });
});

describe('the referential check', () => {
  it('accepts other criteria of the analysis, and an empty list', () => {
    expect(problemsOf(withDependsOn(['income-tax', 'climate-type']))).toEqual([]);
    expect(problemsOf(withDependsOn([]))).toEqual([]);
  });

  it('names an id that is not a criterion, with its path', () => {
    const found = problemsOf(withDependsOn(['income-tax', 'no-such-criterion']));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ severity: 'error', family: 'schema', path: 'cells[0].assertions[0].dependsOn[1]' });
    expect(found[0]!.message).toMatch(/not a criterion of this analysis/);
    expect(validateAnalysis(withDependsOn(['no-such-criterion'])).ok).toBe(false);
  });

  it('refuses the cell\'s own criterion', () => {
    const found = problemsOf(withDependsOn(['rent']));
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toMatch(/its own criterion "rent"/);
  });
});

describe('around the check', () => {
  it('names an id given twice, once', () => {
    const found = problemsOf(withDependsOn(['income-tax', 'income-tax']));
    expect(found).toHaveLength(1);
    expect(found[0]!.path).toBe('cells[0].assertions[0].dependsOn[1]');
  });

  it('is hidden from a viewer who may not see the justification, as the allowlisted projection hides it', () => {
    const a = Analysis.parse(relocation()).cells[0]!.assertions[0]!;
    expect(a.dependsOn).toBeDefined();
    const hidden = redactForViewer(a, { author: true, value: 'shown', justification: false, because: 'round-open' }, 'x');
    expect(hidden.dependsOn).toBeUndefined();
    expect(redactForViewer(a, { author: true, value: 'shown', justification: true, because: 'no-round' }, 'x').dependsOn).toEqual(a.dependsOn);
  });

  it('keeps a criterion that an assertion still depends on, even when its own cells are empty (criteria revision)', () => {
    const doc = Analysis.parse(relocation());
    // Its own cells empty: only the dependence still names it.
    const before = { ...doc, cells: doc.cells.map((c) => (c.criterionId === 'climate-type' ? { ...c, assertions: [] } : c)) };
    const after = { ...before, criteria: before.criteria.filter((c) => c.id !== 'climate-type') };
    const refusals = criteriaRevisionProblems(before, after).filter((p) => /climate-type/.test(p.message));
    expect(refusals.length).toBeGreaterThan(0);
  });
});
