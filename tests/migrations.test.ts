/**
 * The migration harness, run for real.
 *
 * ADR-0006 and #54: "a deliberately-added version 2 in a test migrates a
 * version 1 fixture and back-reports the chain". The real chain refuses a step
 * that would produce a version beyond the current one -- so the hypothetical
 * steps run on a chain built with `createMigrationChain`, which is the same code
 * with a different target. The version-1 fixture is a copy captured at version 1
 * (`tests/fixtures/languages.v1.json`), never the current example regenerated,
 * which would prove only that the current code agrees with itself.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  carriedForward, createMigrationChain, migrate, needsMigration, registerMigration, registeredMigrations,
  missingMigrationSteps, _clearMigrations, DOCUMENT_MIGRATIONS, type VersionedDocument,
} from '../src/core/migrations.js';
import { viewStateMigrations, VIEW_STATE_VERSION } from '../src/core/view-state.js';
import { SCHEMA_VERSION, validateAnalysis } from '../src/core/schema/analysis.js';

const examples = join(dirname(fileURLToPath(import.meta.url)), '..', 'examples');
const here = dirname(fileURLToPath(import.meta.url));
const languagesV1 = (): VersionedDocument =>
  JSON.parse(readFileSync(join(here, 'fixtures', 'languages.v1.json'), 'utf8'));
const languagesV2 = (): VersionedDocument =>
  JSON.parse(readFileSync(join(here, 'fixtures', 'languages.v2.json'), 'utf8'));
const languagesCurrent = (): VersionedDocument =>
  JSON.parse(readFileSync(join(examples, 'languages.json'), 'utf8'));

/**
 * A plausible version 2: `subject.question` becomes `subject.questions`, a list.
 * Its inverse exists so the round trip can be checked by value, not by shape.
 */
const v1ToV2 = {
  from: 1,
  describes: 'subject.question becomes subject.questions, a list',
  migrate(doc: VersionedDocument): VersionedDocument {
    const { question, ...rest } = doc.subject as { question: string };
    return { ...doc, subject: { ...rest, questions: [question] } };
  },
};
const v2ToV1 = (doc: VersionedDocument): VersionedDocument => {
  const { questions, ...rest } = doc.subject as { questions: string[] };
  return { ...doc, subject: { ...rest, question: questions[0] }, schemaVersion: 1 };
};

describe('a deliberately-added version 2', () => {
  it('migrates the version-1 fixture and reports the chain it ran', () => {
    const chain = createMigrationChain({ currentVersion: 2 });
    chain.register(v1ToV2);

    const original = languagesV1();
    expect(original.schemaVersion).toBe(1);
    expect(chain.needsMigration(original)).toBe(true);

    const r = chain.migrate(original);
    expect(r.path).toEqual([1, 2]);
    expect(r.applied).toEqual([v1ToV2.describes]);
    expect(r.document.schemaVersion).toBe(2);
    expect((r.document.subject as { questions: string[] }).questions)
      .toEqual([(original.subject as { question: string }).question]);
    expect(chain.needsMigration(r.document)).toBe(false);

    // Round trip: the step lost nothing, and the input was not mutated.
    expect(v2ToV1(r.document)).toEqual(original);
    expect(original).toEqual(languagesV1());
  });

  it('composes steps and reports every one, in order', () => {
    const chain = createMigrationChain({ currentVersion: 3 });
    // Registered out of order on purpose: the chain is by version, not by call.
    chain.register({
      from: 2, describes: 'adds an empty tags list',
      migrate: (doc) => ({ ...doc, tags: [] }),
    });
    chain.register(v1ToV2);

    const r = chain.migrate(languagesV1());
    expect(r.path).toEqual([1, 2, 3]);
    expect(r.applied).toEqual([v1ToV2.describes, 'adds an empty tags list']);
    expect(r.document).toMatchObject({ schemaVersion: 3, tags: [] });
    expect(chain.registered().map((m) => m.from)).toEqual([1, 2]);
  });

  it('starts a document already at an intermediate version from there', () => {
    const chain = createMigrationChain({ currentVersion: 3 });
    chain.register(v1ToV2);
    chain.register({ from: 2, describes: 'second', migrate: (d) => d });
    const r = chain.migrate({ ...chain.migrate(languagesV1()).document, schemaVersion: 2 });
    expect(r.path).toEqual([2, 3]);
    expect(r.applied).toEqual(['second']);
  });
});

describe('refusals', () => {
  it('refuses a broken chain, naming the missing step', () => {
    const chain = createMigrationChain({ currentVersion: 3 });
    chain.register({ from: 2, describes: 'second', migrate: (d) => d });
    expect(() => chain.migrate(languagesV1())).toThrow(/no migration registered from schema version 1 to 2/);
  });

  it('refuses a document from the future with a message naming the version', () => {
    const chain = createMigrationChain({ currentVersion: 2 });
    expect(() => chain.migrate({ ...languagesV1(), schemaVersion: 7 }))
      .toThrow(/schema version 7; this build reads up to 2/);
  });

  it('refuses registering a step twice, or a step past the current version', () => {
    const chain = createMigrationChain({ currentVersion: 2 });
    chain.register(v1ToV2);
    expect(() => chain.register(v1ToV2)).toThrow(/already registered/);
    expect(() => chain.register({ ...v1ToV2, from: 2 })).toThrow(/at or beyond the current version 2/);
  });

  it('refuses a nonsense target version', () => {
    expect(() => createMigrationChain({ currentVersion: 0 })).toThrow(/positive integer/);
    expect(() => createMigrationChain({ currentVersion: 1.5 })).toThrow(/positive integer/);
  });
});

describe('the package chain, towards SCHEMA_VERSION', () => {
  afterEach(() => _clearMigrations());

  it('migrates the version-1 fixture to the current version, reports the shipped step, and validates', () => {
    const r = migrate(languagesV1());
    expect(r.path).toEqual([1, 2, 3, 4, SCHEMA_VERSION]);
    expect(r.applied).toEqual(DOCUMENT_MIGRATIONS.map((m) => m.describes));
    // The additive step changes the version and nothing else.
    expect(r.document).toEqual({ ...languagesV1(), schemaVersion: SCHEMA_VERSION });
    expect(validateAnalysis(r.document).ok).toBe(true);
  });

  it('migrates the version-2 fixture by the steps from 2, 3 and 4, which change the version and nothing else (#390, #403)', () => {
    const r = migrate(languagesV2());
    expect(r.path).toEqual([2, 3, 4, 5]);
    expect(r.applied).toEqual([2, 3, 4].map((v) => DOCUMENT_MIGRATIONS.find((m) => m.from === v)!.describes));
    expect(r.document).toEqual({ ...languagesV2(), schemaVersion: 5 });
    expect(validateAnalysis(r.document).ok).toBe(true);
  });

  it('migrates the version-3 fixture by the steps from 3 and 4, which change the version and nothing else (#403)', () => {
    const v3 = JSON.parse(readFileSync(join(here, 'fixtures', 'languages.v3.json'), 'utf8'));
    const r = migrate(v3);
    expect(r.path).toEqual([3, 4, 5]);
    expect(r.applied).toEqual([3, 4].map((v) => DOCUMENT_MIGRATIONS.find((m) => m.from === v)!.describes));
    expect(r.document).toEqual({ ...v3, schemaVersion: 5 });
    expect(validateAnalysis(r.document).ok).toBe(true);
  });

  it('keeps a version-4 document readable when a page selector broke the version-5 rules (#408)', () => {
    const v4 = JSON.parse(readFileSync(join(here, 'fixtures', 'languages.v4.json'), 'utf8'));
    expect(migrate(v4).document).toEqual({ ...v4, schemaVersion: 5 });

    const loose = [
      { type: 'PageSelector', index: -1.5, label: 'iv' },
      { type: 'PageRegionSelector', page: 0.5, rect: { x: 0, y: 0, w: 1, h: 1 } },
    ];
    const fine = [{ type: 'PageSelector', index: 0, label: '1' }, { type: 'PageRegionSelector', page: 3 }];
    const cell = v4.cells[0];
    cell.assertions[0].evidence = [{ id: 'e-loose', target: 'urn:x', sourceType: 'primary', selectors: [...loose, ...fine] }];
    const before = structuredClone(v4);

    const out = migrate(v4).document as typeof v4;
    const moved = out.cells.find((c: { alternativeId: string; criterionId: string }) =>
      c.alternativeId === cell.alternativeId && c.criterionId === cell.criterionId);
    expect(moved.assertions[0].evidence[0].selectors).toEqual([
      ...loose.map((s) => ({ type: 'FragmentSelector', value: JSON.stringify(s) })), ...fine,
    ]);
    expect(validateAnalysis(out).ok).toBe(true);
    expect(v4).toEqual(before); // the input is not mutated

    // An empty label beside a good page number: the page stays readable.
    cell.assertions[0].evidence[0].selectors = [{ type: 'PageSelector', index: 2, label: '' }];
    const dropped = migrate(v4).document as typeof v4;
    expect(JSON.stringify(dropped.cells)).toContain('{"type":"PageRegionSelector","page":2}');
    expect(validateAnalysis(dropped).ok).toBe(true);

    // A non-finite page number was refused by version 4 and stays refused.
    cell.assertions[0].evidence[0].selectors = [{ type: 'PageRegionSelector', page: Infinity }];
    expect(validateAnalysis(migrate(v4).document).ok).toBe(false);

    // A selector wrong in another way too is left for the validator to name.
    cell.assertions[0].evidence[0].selectors = [{ type: 'PageSelector', index: -1, label: 7 }];
    expect(validateAnalysis(migrate(v4).document).ok).toBe(false);
  });

  it('leaves a current document alone and reports an empty chain', () => {
    const doc = languagesCurrent();
    expect(doc.schemaVersion).toBe(SCHEMA_VERSION);
    expect(needsMigration(doc)).toBe(false);
    const r = migrate(doc);
    expect(r.path).toEqual([SCHEMA_VERSION]);
    expect(r.applied).toEqual([]);
    expect(validateAnalysis(r.document).ok).toBe(true);
  });

  it('refuses a document from the future by version, not with a validation dump', () => {
    expect(() => migrate({ ...languagesV1(), schemaVersion: SCHEMA_VERSION + 1 }))
      .toThrow(new RegExp(`schema version ${SCHEMA_VERSION + 1}; this build reads up to ${SCHEMA_VERSION}`));
  });

  it('refuses a step past SCHEMA_VERSION, so a test cannot quietly extend the real chain', () => {
    expect(() => registerMigration({ ...v1ToV2, from: SCHEMA_VERSION }))
      .toThrow(/bump SCHEMA_VERSION first/);
    expect(registeredMigrations()).toEqual([...DOCUMENT_MIGRATIONS]);
  });

  it('keeps separate chains separate', () => {
    // What lets view state migrate independently of the document: a chain built
    // for it shares nothing with this one.
    const other = createMigrationChain({ currentVersion: 2 });
    other.register(v1ToV2);
    expect(registeredMigrations()).toEqual([...DOCUMENT_MIGRATIONS]);
    expect(needsMigration(languagesCurrent())).toBe(false);
  });
});

describe('carrying an earlier document forward for a consumer that takes it as found', () => {
  it('migrates an earlier version, and a document with no version, and says what validateAnalysis alone would say of the first', () => {
    expect(validateAnalysis(languagesV1()).problems.find((p) => p.ruleId === 'schema-version-readable')?.message)
      .toMatch(new RegExp(`version 1; this build reads version ${SCHEMA_VERSION}, and carries an earlier one forward with \`migrate\``));
    expect(carriedForward(languagesV1()).schemaVersion).toBe(SCHEMA_VERSION);
    expect(validateAnalysis(carriedForward(languagesV1())).ok).toBe(true);
    const { schemaVersion: _omitted, ...bare } = languagesV1();
    expect(validateAnalysis(carriedForward(bare)).ok).toBe(true);
  });

  it('leaves alone what migrate would refuse or misread, so the validator names the real problem', () => {
    for (const odd of [{ ...languagesV1(), schemaVersion: SCHEMA_VERSION + 1 }, { ...languagesV1(), schemaVersion: '1' },
      { ...languagesV1(), schemaVersion: 0.5 }, { ...languagesV1(), schemaVersion: 0 }, null, 3, [1]]) {
      expect(carriedForward(odd)).toBe(odd);
    }
    expect(validateAnalysis({ ...languagesV1(), schemaVersion: '1' }).problems.map((p) => p.message).join())
      .toMatch(/which is not a version this build can read or migrate/);
  });
});

describe('every version bump registers a step (#54)', () => {
  it('names the versions a chain has no step from', () => {
    const chain = createMigrationChain({ currentVersion: 4 });
    expect(chain.missingSteps()).toEqual([1, 2, 3]);
    chain.register(v1ToV2);
    chain.register({ from: 3, describes: 'a no-op still counts', migrate: (d) => d });
    expect(chain.missingSteps()).toEqual([2]);
  });

  it('a chain keeps its shipped steps through clear(), so the seam cannot fake a gap (#165)', () => {
    const chain = createMigrationChain({ currentVersion: 2, steps: [v1ToV2] });
    expect(chain.missingSteps()).toEqual([]);
    chain.clear();
    expect(chain.missingSteps()).toEqual([]);
    expect(chain.migrate(languagesV1()).path).toEqual([1, 2]);
    expect(() => chain.register(v1ToV2)).toThrow(/already registered/);
  });

  it('the package chain\'s seam keeps the shipped steps too', () => {
    _clearMigrations();
    expect(registeredMigrations()).toEqual([...DOCUMENT_MIGRATIONS]);
  });

  it('the shipped document chain is complete: bumping SCHEMA_VERSION without a step fails here', () => {
    // Vacuously empty at version 1. When the version is bumped, this test is
    // what refuses a release whose stored version-1 documents cannot load.
    expect(missingMigrationSteps()).toEqual([]);
    expect(migrate(languagesV1()).document.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it('the shipped view-state chain is complete too, on its own version', () => {
    expect(viewStateMigrations.missingSteps()).toEqual([]);
  });
});

describe('view state migrates independently of the document (#54)', () => {
  it('runs on its own chain and its own version', () => {
    expect(viewStateMigrations.currentVersion).toBe(VIEW_STATE_VERSION);
    expect(viewStateMigrations.registered()).toEqual([]);
  });

  it('a document from a future schema is refused while view state still loads, and the reverse', () => {
    const doc = { ...languagesV1(), schemaVersion: SCHEMA_VERSION + 1 };
    expect(() => migrate(doc)).toThrow(/this build reads up to/);
    const vs = { schemaVersion: VIEW_STATE_VERSION };
    expect(viewStateMigrations.migrate(vs).path).toEqual([VIEW_STATE_VERSION]);

    expect(() => viewStateMigrations.migrate({ schemaVersion: VIEW_STATE_VERSION + 1 })).toThrow(/reads up to/);
    expect(migrate(languagesCurrent()).path).toEqual([SCHEMA_VERSION]);
  });
});
