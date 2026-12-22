# Schema v1 — frozen 2026-10-12

**Schema version 1 of the comparanda analysis document is frozen as of 2026-10-12.** From this date, any change to what `schema/comparanda.v1.json` accepts costs what `skills/comparanda-dev-schema-change/SKILL.md` says it costs: a `SCHEMA_VERSION` bump, a registered migration step (a no-op one for an additive change), a regenerated artifact, and a coordinated `cross-repo` change with `rubricator`. The freeze is issue #57; the decisions it needed are recorded, with their reversibility, in issue #167.

## Where the contract lives

- **Immutable:** the `schema-v1` git tag, and the GitHub release of the same name, which carries both artifacts. The emitted `$id` is the tag's raw URL, so the artifact names its own fixed location.
- **Working copy:** `schema/comparanda.v1.json` and `schema/vocabularies.v1.json` on `main`. A test re-emits both and requires byte-identical output, so the committed copy cannot fall behind the code.
- **Not yet:** an npm release. The tarball already ships `schema/`, but a first publish claims the package name, which is the owner's call (#119).

Any JSON Schema 2020-12 validator consumes the artifact; `tests/generic-validator.test.ts` proves it with Ajv in strict mode, against every example.

## What "frozen" means here

1. **The shape is closed.** Every object refuses keys the schema does not name, in zod (`strictObject`) and in the artifact (`additionalProperties: false`), and no field is left as an unconstrained "anything" — `Suggestion.proposed` is typed as the `Assertion` it proposes. The one deliberate exception is the `params` of a vocabulary declaration, which carries an extension's own parameters. An own `__proto__` key, which zod would accept and drop, is refused by `validateAnalysis` as the artifact refuses it. Before the freeze both validators accepted unknown keys and zod dropped them on parse, so an old document's renamed field validated and was lost on load-then-save (#165). Extension has its own home: the declared vocabularies (`missingCodes`, `reductions`, `scales`), each refining a core member through `broader`.
2. **The version is one integer, pinned.** `schemaVersion` is `const: 1` in the artifact and `literal(1)` in zod, so a generic validator refuses a `0`, a `0.5` or a `2` exactly as this package does; `validateAnalysis` says which version a refused document declared. There is no MINOR: under a closed schema an older reader cannot load a document with a field it does not know, so every change is a bump, and the migration chain carries readers forward. §3.3 of `docs/cross-repo-coordination.md` is amended to say so.
3. **Closing is the reversible direction.** Opening the shape later keeps every stored document valid; closing it later would not. That asymmetry is why the freeze closes it now.
4. **The harness is complete at v1.** `DOCUMENT_MIGRATIONS` is empty, because there is no version 0; a document without `schemaVersion` reads as 1. A test fails the build the moment `SCHEMA_VERSION` is bumped without a step, and a version-2 test fixture runs through the same chain code.

## Fields pulled forward, and why

The rule from the schema epic (#3): **if adding a field afterwards would be a migration through every stored analysis, it ships in v1.** These are the fields that are in v1 for that reason rather than because something uses them today. Each is exercised by the messy fixture, `examples/relocation.json`, and `tests/schema-v1-freeze.test.ts` fails if one stops being exercised.

| field | why it could not wait | ADR |
|---|---|---|
| `Cell.assertions[]` (a cell is a set of assertions) | multi-rater retrofitted onto single-value cells is a migration through every stored analysis | 0011 |
| `Assertion.independence`, `procedureId`, `Analysis.procedures` | five draws of one model stored as five raters cannot be told apart afterwards | 0022, 0023 |
| `Assertion.roundId`, `Analysis.rounds` | a round recorded after the fact cannot say what raters saw | 0023 |
| `Analysis.criteriaVersion`, `Criterion.definedInVersion`, `Assertion.criteriaVersion` | a score cannot be dated against a definition retroactively | 0003 (#62) |
| `Criterion.defaultMeasurement.preference` and `.range` | dominance and screening are undefined without them | 0018 |
| `Criterion.acceptability` | a veto floor added later changes which alternatives were screened out | 0015, 0018 |
| `Assertion.missing` as a code object, extensible through `broader` | a bare null cannot be qualified afterwards | 0009, 0030 |
| `Assertion.disclosure` | disclosure is orthogonal to presence; folding it into `missing` later is a migration | 0021 |
| `EvidenceRef.stance`, `sourceType`, `derivedFrom`, `check` | a citation's direction and pedigree cannot be reconstructed from a URL | 0014 |
| `Criterion.definition` (structured), `provenance`, `Analysis.rejectedCriteria` | the frame's history is lost the moment it is edited | 0003 (#61, #63) |
| `Group` on both axes, `Analysis.inapplicable`, tombstones | structural absence and deletion that keeps annotations | 0008, 0011 |
| `Analysis.suggestions`, `threads` | collaboration arrives in Phase 4; its storage had to be in Phase 1 | 0011 |

Two pulled-forward fields are exercised by tests rather than by the fixture, deliberately: `Assertion.perturbation` (a perturbed draw would change the fixture's pinned "3 draws of one model" reading; `tests/independence.test.ts`) and `Criterion.weights.substitution` (the fixture carries no aggregation, per ADR-0015; `tests/substitution-weight.test.ts`).

## Stated limits of v1

- **A suggestion proposes an assertion, and only that.** `Suggestion.proposed` is an `Assertion`, held to the same no-bare-null and admitted-value rules as a stored one. A suggestion may still be *anchored* to a criterion, a group or the analysis (to propose a score in context), but a proposed *structural* edit — relabel a criterion, move a group — has no payload in v1. ADR-0011 attaches proposals to cells; widening `proposed` to a union later is backward-compatible under the closed shape.
- **`__proto__` is refused by `validateAnalysis`, not by `Analysis.parse`.** zod accepts an own `__proto__` key and drops it; the boundary that refuses it, as the artifact does, is `validateAnalysis` — which is the boundary every producer is told to use. Open maps (`params`, anchor `levels`, `measurements`) accept it, as the artifact does.

## Deferred from the freeze, with reasons

- **#122**, the working-note correction sweep: docs only, it does not touch the schema, and its own text says to wait for rubricator's ADR renumbering.
- **#143**, target criteria in `atLeastAsGood` and screening: analysis behaviour over existing fields; it changes no field.
- **#119**, the first npm publish: the owner's call; the tag and release are the immutable location until then.

## Version 2 (2026-11-09)

Version 2 is the first bump under the freeze's own rules (#307, request 17): one additive field, **`Assertion.confidence`** (`high | medium | low`, optional, no default), the widening of `rejectedCriteria[].reasonCode` by four codes (#315), the optional **`Measurement.neutral`** (#311), and one registered no-op migration step, `from: 1`, which changes the version and nothing else. A version-1 document therefore reads as a version-2 document after `migrate`; `validateAnalysis` refuses an unmigrated one by version, as it always did. The artifacts are emitted as `schema/comparanda.v2.json` and `schema/vocabularies.v2.json` (the emitter names them by `SCHEMA_VERSION`), with `$id` the `schema-v2` tag; the `.v1.json` files stay in the repository as the frozen version-1 contract, no longer re-emitted. `tests/fixtures/languages.v1.json` is the version-1 document the migration tests run, captured at its version.

Version 2 was **held back until the three requests queued for it had landed** (`Assertion.confidence`, the reject-reason codes #315 and `Measurement.neutral` #311; all have). Under a closed shape an older version-2 reader cannot load a later version-2 document that carries a field it does not know, and the version would already say 2, so no step would run: two shapes under one integer is exactly what clause 2 above forbids. So the `schema-v2` tag (which the artifact's `$id` names) was not cut, and the companion did not add 2 to the versions it emits, until the set was complete. It is complete: cutting the tag and its release, which carries both artifacts as `schema-v1` did, is the owner's release act.

The standalone build carries an earlier document forward (`carriedForward`) before validating, so a producer still on version 1 builds; `validateAnalysis` on its own says the version is earlier and to run `migrate`.

## Version 3 (request 21, #390)

Version 3 adds one optional field, **`Assertion.dependsOn`** (an array of criterion ids; `[]` means asked, none; absent means not asked), and one registered no-op migration step, `from: 2`. The validator checks it referentially (`depends-on-resolves`): each id must be a criterion of the analysis and not the cell's own. The artifacts are `schema/comparanda.v3.json` and `schema/vocabularies.v3.json`; the version-2 files stay as the frozen version-2 contract, and `tests/fixtures/languages.v2.json` is the version-2 document the migration test runs. The `schema-v3` tag and release (carrying both artifacts) were cut on 2026-12-04 at the commit that landed #384, so the artifact's `$id` is now a live location.

Version 3 also carries the optional **`Analysis.savedViews`** and **`Analysis.viewSequences`** (#384, request 22): the shared and locked views kept beside the analysis and the sequences over them, checked by `saved-views-resolve` (no personal view, only this analysis's views and sequences; a step whose view is gone is not refused, it renders as a broken step). Two things to know. A kept view's arrangement is closed like every other object in the artifact, so it refuses keys it does not name, where the view-state reader used to drop them silently. And its snapshot pins the view-state version (`schemaVersion: 1`), so a later view-state version is also a new analysis schema version. `ownerId` and the `by` of an event are opaque ids, not checked against `authors`.

## Version 4 (requests 23 and 24, #403, #404)

Version 4 adds two optional **selector types** to the stored set (`Selector`, the evidence-reference locators), one optional field on `Rendition`, and one registered no-op migration step, `from: 3`. **`PageSelector{index, label}`** names a whole page: `index` is 0-based (like `PageRegionSelector.page`), `label` is the page's printed label ("iv" at index 3); both are required. **`FragmentSelector{value, conformsTo}`** is the W3C Web Annotation fragment selector: `value` is a fragment under the syntax that the URI `conformsTo` names (for example an RFC 3778 `page=4`); `conformsTo` is optional, as in the W3C model. A text-fragment link is rendered from a text quote and never stored. Decisions taken with the request, as recommended: `PathSelector` stays in the stored set (dropping it would be a breaking change to documents that carry one, and `rubricator` already refuses it at write time), and a line range's `contentHash` stays on `LineRangeSelector`, which it protects, and does not travel in a fragment. The artifacts are `schema/comparanda.v4.json` and `schema/vocabularies.v4.json`; the earlier files stay as the frozen earlier contracts, and `tests/fixtures/languages.v3.json` is the version-3 document the migration test runs. **`Rendition.agentProduced`** (request 24, #404) is `{reasons: string[]}`, the marker that a source record was written by the producing agent (a re-ingested agent summary rather than a fetched source); absent means not marked, and it is never defaulted. The normalisation and chunking details that `rubricator` keeps beside a rendition are not stored. The `schema-v4` tag and release are cut once both requests are in.

## Version 5 (request 25, #408)

Version 5 tightens the two page selectors: `PageSelector.index` and `PageRegionSelector.page` are non-negative whole numbers, and `PageSelector.label` is non-empty. It is the first step that changes data: the registered migration `from: 4` keeps a selector that version 4 admitted and version 5 refuses as an opaque `FragmentSelector` whose `value` is the old selector as JSON, so no page number or label is guessed and the reference still names a span; a page selector whose only fault is an empty label becomes a `PageRegionSelector` for the same page instead. Every other version-4 document is a version-5 one unchanged. The artifacts are `schema/comparanda.v5.json` and `schema/vocabularies.v5.json`; `tests/fixtures/languages.v4.json` is the version-4 document the migration test runs.
