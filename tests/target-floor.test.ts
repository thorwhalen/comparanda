/**
 * A floor on a `target` criterion is refused, and screening never reads one as a minimum (#143, ADR-0019 clause 7).
 *
 * Screening and the affordances read the criterion-level floor, so the document-level rule is what holds
 * the line: `validateAnalysis` refuses it, `screen` and `screens` leave it alone on an unvalidated document.
 */
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Analysis, validateAnalysis, screen } from '../src/index.js';

const relocation = () => JSON.parse(fs.readFileSync(new URL('../examples/relocation.json', import.meta.url), 'utf8'));

function withTarget() {
  const doc = relocation();
  const crit = doc.criteria.find((c: { acceptability?: unknown }) => c.acceptability);
  crit.defaultMeasurement = { ...crit.defaultMeasurement, preference: 'target', range: { ...crit.defaultMeasurement.range, target: 8 } };
  for (const m of Object.values(crit.measurements ?? {})) (m as { preference: string }).preference = 'target';
  return { doc, id: crit.id as string };
}

describe('a floor on a target criterion (#143)', () => {
  it('the shipped example has a floor on a directional criterion and validates', () => {
    expect(validateAnalysis(relocation()).ok).toBe(true);
  });

  it('is refused at the criterion, naming ADR-0019 clause 7', () => {
    const { doc, id } = withTarget();
    const r = validateAnalysis(doc);
    const found = r.problems.filter((p) => /ADR-0019 clause 7/.test(p.message) && p.path.endsWith('.acceptability'));
    expect(r.ok).toBe(false);
    expect(found.length).toBeGreaterThan(0);
    expect(found[0]!.message).toContain(`"${id}"`);
  });

  it('is not screened as a plain minimum on a document that skipped validation', () => {
    const { doc, id } = withTarget();
    const result = screen(Analysis.parse(doc), 'score');
    expect(result.screenedOn).not.toContain(id);
    expect(result.flagged.some((f: { criterionId: string }) => f.criterionId === id)).toBe(false);
    expect(result.notes.join(' ')).toContain('not screened');
  });
});
