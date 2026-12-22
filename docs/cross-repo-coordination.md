# Cross-repo coordination — `comparanda` and `rubricator`

**This file is canonical here, in `comparanda`, and is linked from `rubricator` rather than copied
into it.** There is no second copy. If you are reading a duplicate, delete it — a coordination plan
that exists twice is a coordination plan that disagrees with itself, which is the exact failure it
is written to prevent.

Written to be read from either repository. Paths are given repo-qualified
(`comparanda: docs/adr/0011-collaboration.md`) because a relative link only resolves on one side.

---

## 0. The situation

Two repositories, one contract.

- **Code depends one way.** `rubricator` consumes `comparanda`'s published JSON Schema and validates
  at the boundary. `comparanda` never depends on `rubricator`, and must not be able to tell whether
  a human, an agent or a script produced an analysis, except through the authorship metadata every
  value carries (`comparanda: docs/adr/0002-scope-and-non-goals.md`,
  `rubricator: docs/adr/0002-separation-from-comparanda.md`).
- **Requirements flow both ways.** `rubricator`'s Phase 0 research produced **seven schema
  requests** (`rubricator: docs/research/findings-method.md § Schema requests to comparanda`), and
  `comparanda`'s own terminology research independently found that criteria must carry a **direction
  of preference** and a **declared range**, or dominance and screening are undefined
  (`comparanda: docs/research/findings-terminology.md` findings #4, #5, #11). The two research
  rounds converged on the same conclusion from opposite ends. That convergence is the strongest
  evidence available that these fields belong in v1.
- **This was written when both repositories were documentation only, and that is no longer true**
  (corrected 2026-08-22). `comparanda` has the `zod/mini` schema, a migration harness, the
  declaration substrate, dominance and screening — roughly 2,800 lines with a test suite.
  `rubricator` has a schema facade, a citation ladder and a traversal planner, and enforces its
  determinism boundary by AST analysis in CI. **What has not moved is the artifact between them**:
  `scripts/emit-json-schema.ts` does not exist, so `pnpm prepublishOnly` fails and no JSON Schema
  has ever been emitted. The gates are therefore *not* uniformly ahead of us — Gate 2a is a reading
  nobody has done, Gate 2b is blocked on a file nobody has written, and both fixtures are still a
  README. Read every "ahead of us" below with that correction.
- **The contract is two artifacts.** `comparanda.v<N>.json` (N the current `SCHEMA_VERSION`) carries the shape; `vocabularies.v<N>.json`,
  emitted beside it in the same pass, carries the closed core of each extensible vocabulary and
  where its declarations live in the document. A JSON Schema cannot say "open, and here is the
  closed core underneath it" without closing it. `rubricator` **vendors both together**, refreshed
  by one command, so they can never be half-updated
  (`comparanda: docs/adr/0004-schema-first-with-zodal.md`, amended 2026-08-22).

The asymmetry that governs everything: **absorbing a field before v1 freezes costs a line in a
schema file; absorbing it after costs a migration through every stored analysis.**
`comparanda: docs/adr/0011-collaboration.md` names that hazard for multi-rater. Four of the seven
requests are per-assertion fields, so they arrive through exactly that door.

---

## 1. The gates

Three. Each one is a stall, so each has to earn its place by naming work that is *provably wrong* if
started early — not merely awkward. The rejected candidates in §1.4 matter as much as the accepted
ones.

Gate names are `tool-surface`, `schema-v1` and `eval-suite`. They are **not** issue labels — neither
repository's label set contains them. They are the value of the `gate` field an epic or issue
carries, and the string must match one of those three exactly, or `none`. Nothing is ever gated on
"partly" a gate: if only some issues in an epic are blocked, the gate goes on those issues and the
epic stays `none`.

### Gate 1 — `tool-surface`: `rubricator` declares the request set complete

**Owned by** `rubricator`.

**Passes when:**

- [ ] The MCP tool surface is frozen — names, signatures, contracts, and the minimum viable subset.
      (`rubricator: docs/research/findings-method.md § Proposed MCP tool surface` proposes 19 tools,
      11 minimum viable; freezing does not mean building all 19.)
- [ ] `rubricator: docs/adr/PENDING-ACTIONS.md` entries 1–3 are settled — the host framework, the
      determinism boundary, and the structured-output JSON Schema subset. Entry 3 in particular is a
      hard constraint on signatures and is pure rework if retrofitted.
- [ ] Every field `rubricator` must read from or write into a comparanda document is either already
      in the schema sketch (§2.1) or filed as a request (§3).
- [ ] One issue in `rubricator` states, in terms a reader can check: *the request set is complete as
      of tool surface vN*.

**Blocks:** Gate 2, and nothing else. In particular it does **not** block `rubricator`'s prompts,
corpus tools, citation ladder, traversal planner, connector scaffolding or evaluation harness
design — see §2.2.

**Why it is load-bearing:** `comparanda` cannot close intake on a set that is still growing. The
tool surface is the artifact that determines what the agent writes; until it stops moving, "we have
heard everything" is unknowable rather than merely unknown. A request discovered after the surface
freezes has nowhere to land, which is why the freeze and the request deadline are the same event.

### Gate 2 — `schema-v1`: the contract exists, versioned and published

**Owned by** `comparanda`. Two halves, both required, in this order.

**2a — intake closed.**

- [ ] Every one of the seven requests in the §7 register carries a recorded disposition:
      `accept-v1`, `accept-later` (with the migration it will cost, named), `reject` (with a
      reason), or `needs-shape` (bounced back for a concrete JSON fragment). **Zero requests in the
      state "nobody has read it."**
- [ ] The six field-shaping Tier 1 entries in `comparanda: docs/adr/PENDING-ACTIONS.md` are settled:
      new ADR-0018 (preference, range, thresholds), new ADR-0019 (dominance over incomplete data),
      ADR-0009 amended (missingness codes), new ADR-0020 (two kinds of weight), new ADR-0021
      (disclosure orthogonal to presence), new ADR-0023 (rounds). New ADR-0017 is also required
      because it names the library the schema is authored in.

**A caveat on that list.** `comparanda`'s Tier 1 has **nine** entries, not six. The two not named
above — item 8 (ADR-0015 amended, analyses) and item 9 (ADR-0003 amended, vocabulary) — do not shape
the cross-repo contract, so they are not Gate 2a's business. They **do** block 2b, because
`comparanda`'s own schema issues depend on them (the core analysis document is written in ADR-0003's
vocabulary). Gate 2a is the contract-shaping subset; all nine block the schema code.

**2b — published.**

- [ ] The zodal schema is written, and TypeScript types are derived from it, never parallel.
- [ ] The migration harness ships **with version 1**, with a registered (no-op) v1 step, per
      `comparanda: skills/comparanda-dev-schema-change/SKILL.md` rule 1.
- [ ] JSON Schema emission is a Node-only, build-time step and appears in no browser entry point.
- [ ] The artifact is published at an **immutable, versioned path** and is fetchable without running
      the package.
- [ ] Every analysis document carries `schemaVersion`.
- [ ] Both example fixtures validate, and the messy one exercises the parts the clean one cannot
      (`comparanda: examples/README.md`).

> [!NOTE]
> **Amended 2026-10-12 — 2b passed; v1 is frozen** (`comparanda: docs/schema-v1.md`, #57). Two items are met in a different form than written. The "registered (no-op) v1 step" cannot exist, because there is no version 0 to migrate from (a document without `schemaVersion` reads as 1); its enforceable form shipped instead: `DOCUMENT_MIGRATIONS` is empty at v1, and a test fails the build if `SCHEMA_VERSION` is bumped without a step. The immutable path is the `schema-v1` git tag and its GitHub release; npm follows with the first publish (#119).

**Blocks (in `rubricator`):** `analysis_validate` against the real schema; the
`rubricator://schema/comparanda/{version}` resource; the declared-emit set; any claim of
conformance; the end-to-end demo. **Blocks (in `comparanda`):** 2b's *schema code* blocks Phase 2
core logic; 2b's *publication* blocks nothing internally.

**Why 2a is load-bearing and not a stall:** disposition is not implementation. A request can be
rejected in one sentence. The gate costs a reading, not a feature. What it buys is that no field
enters the schema by surprise after v1 — which is the only expensive outcome in this whole plan.

**A legitimate way to pass 2b early:** publish `1.0.0-rc` covering only the fields the first demo
needs, provided the *expensive-to-retrofit shapes* are in it — per-assertion structure, missingness
reason codes, criterion `preference` and `range`, the `rounds` field. Everything else is
additive-optional and therefore a MINOR bump, not a migration. See §6.

### Gate 3 — `eval-suite`: conformance is demonstrated, not asserted

**Owned by** both.

**Passes when:**

- [ ] The fixture rule of §4 is in force: every fixture in either repository that *is* a comparanda
      document validates in that repository's CI, against a pinned schema version.
- [ ] `rubricator` emits at least one analysis from a real public corpus that validates with
      `strict=true`.
- [ ] `comparanda` loads and renders every fixture in the shared set without a runtime error.
- [ ] `rubricator`'s evaluation suite (`rubricator: docs/adr/0008-evaluation.md`) runs at least the
      schema-validity, citation-faithfulness and refusal-to-guess arms against those fixtures.

**Blocks:** a `1.0.0` release of either package; the demo being called *done*; and any claim that a
prompt edit is an improvement rather than churn — which is ADR-0008's whole argument.

**Why it is load-bearing:** everything before this gate is two teams asserting they agree. This is
the first point at which a machine checks.

### 1.4 Gates deliberately *not* taken

Each of these looked like a gate and is not. Recording the rejections is what stops them being
reinvented.

| Rejected gate | Why it is not one |
|---|---|
| "All `comparanda` ADRs settled before `rubricator` starts" | Only the six field-shaping Tier 1 entries touch the contract. Seriation, agreement statistics, matrix accessibility, non-colour channels, the view set and the standalone build — Tiers 2 and 3 — are invisible to `rubricator` forever. |
| "The view exists before `rubricator` emits" | An analysis is a JSON document. It is checkable with a validator and readable in a text editor. The view is how a *team argues about it*, not how it is verified. |
| "`rubricator`'s host framework / `aix` facade settled before `comparanda` writes schema" | `comparanda` does not import Python. These are internal to `rubricator` and block only `rubricator`. |
| "Prompts frozen before schema" | Prompts are content, not contract (`rubricator: CLAUDE.md`). A prompt edit is a file edit in one repo. |
| "`rubricator` waits for the real schema before writing any code" | Explicitly contradicted by `rubricator: BRIEF.md` Phase 0: build against the domain model and a hand-written sketch until the real one lands. §2.1 makes this safe. |
| "A joint release train" | Two languages, two registries, two release rhythms. The version handshake in §3.3 is what replaces it, and it is cheaper. |

---

## 2. What runs in parallel

This is the valuable half of the document. Almost everything is parallel; the gates touch a thin
seam.

### 2.1 The mechanism that makes `rubricator`'s parallelism safe

Do not have `rubricator` code "assume a schema". Have it depend on **one indirection**:

- Write `rubricator: docs/schema-sketch/comparanda-analysis.sketch.json` — a hand-written JSON
  Schema in the domain-model vocabulary (alternatives, criteria, subject, measure, missing), marked
  `provisional`, containing both the fields the domain model already describes **and** the fields
  the seven requests ask for. Every requested field carries `"x-requested": true` and a pointer to
  the request issue.
- All validation in `rubricator` goes through a single `SchemaSource` facade with two
  implementations: `SketchSchema` and `PublishedSchema(version)`. Nothing else in the codebase names
  a schema file. Swapping at Gate 2 is one line at the composition root.
- **The sketch is not thrown away at Gate 2.** `diff(sketch, published v1)` is the enumerable list of
  changes Gate 2 forces on `rubricator` — and, filed *before* the swap, it is also the most honest
  possible statement of which requests landed. This turns a frightening swap into a checklist.

A second, smaller mechanism: keep the seven requests **shaped**, not prose. A request that arrives as
a JSON fragment plus a validator can be evaluated by `comparanda` in minutes. A request that arrives
as a paragraph gets deferred, and deferral is how a field ends up post-v1.

### 2.2 `rubricator` work that needs nothing from `comparanda`

Build all of this now, against the sketch.

1. **The whole tool surface definition** — names, signatures, contracts, granularity, the minimum
   viable subset, the deliberately-absent list. `rubricator: BRIEF.md` calls this the core artifact
   of the project.
2. **`corpus_add` / `corpus_search`** — the versioned normaliser, the chunker, stable document and
   span ids, character offsets into the normalised full document, BM25 plus normalised substring
   with a fixed tokenizer and deterministic tie-break. Spans live in `rubricator`'s own id space
   until they are written into an evidence reference; nothing here touches the contract.
3. **`check_citations` — the eight-step deterministic ladder.** Pure string algorithms: normalise,
   resolvability, exact containment, bounded-edit-distance containment, drift classification,
   span-size sanity, numeric-claim agreement, polarity trap. `rubricator`'s own research calls this
   tool "not cuttable — it is the product." It touches the schema only where it writes a verdict.
4. **The evidence-reference locator profile** (narrowed W3C Web Annotation selectors, quotes as
   truth, positions as hints) as a standalone typed module with round-trip serialisation tests. This
   is simultaneously the largest schema request and a self-contained deliverable; building it first
   is what converts request #5 from an ask into an *accept-this-shape*.
5. **`plan_traversal`** — a pure function of `(seed, items)`. Zero dependency, and the connector's
   strongest available variance mitigation.
6. **All ten prompts** — `run-analysis`, `frame`, `enumerate-alternatives`, `propose-criteria`,
   `confirm-frame`, `score-cell`, `score-column`, `review`, `audit-existing`, `resume`. Draft
   `propose-criteria` first and hardest.
7. **Every remaining ADR in `rubricator: docs/adr/PENDING-ACTIONS.md`** — the determinism boundary,
   the structured-output subset, the scoring protocol, scales and the two uncertainties, criteria
   revisability, source type and stance, durable partial documents, variance policy per runtime, the
   `aix` facade rule.
8. **The six `aix` facade gaps** — a completion primitive that does not discard the response,
   concurrent sampling, membership enforcement in `constrained_answer`, provider-enforced structured
   output, documented seed support with capability probing, error propagation in batch chat. All
   against the local `aix` package; `comparanda` is not in the picture.
9. **The MCP client-capability probe** — a throwaway server that logs `clientCapabilities` from the
   target clients. One afternoon, and it decides whether the `frame_confirm` fallback path matters
   enormously or not at all.
10. **The store behind a `Mapping` interface**, in the platform user-data directory, never inside the
    package. The *record format* is a comparanda document, so this depends on the sketch, not on v1.
11. **The numeric tools** — `aggregate_assertions`, `stability_report` (dominance survival rate,
    Pareto-set churn, per-criterion test–retest agreement), `compute_coupling_matrix`,
    `fit_bradley_terry`. Order statistics and vendored numerics over in-memory structures.
12. **The evaluation harness design and the arms that settle the open questions** — `cellwise` vs
    `in_session_isolated`, withheld prior vs visible prior, anchors on vs off. These need a corpus
    and a model, not a schema.

### 2.3 `comparanda` work that needs nothing from `rubricator`

Which is to say: nearly all of it, once Gate 2a is closed.

1. **The zodal schema itself, the migration harness, JSON Schema emission, versioning.** Gate 2a is
   the only input from the other repo, and it is an input of *decisions*, not of code.
2. **Both example fixtures, hand-authored** — `languages.json` clean, `relocation.json` deliberately
   messy. These do not need an agent; they need a person and an afternoon, and they must exist
   *before* `rubricator` can be judged, because they are the reference documents.
3. **All of Phase 2 core logic** — view state, saved views, dirty-state comparison, store adapters
   and the capability-driven fallback chain, completeness reporting, necessary/possible dominance
   over interval completions, conjunctive screening, seriation, Krippendorff's alpha (own it, about
   eighty lines).
4. **All of Phase 3 view** — the matrix, the encodings including the blended one that changes minds,
   the rater dot strip, reorder, group, select, the detail panel, and the four accessibility
   constraints that fail a PR on their own.
5. **All of Phase 5** — the standalone single-file build, the CSP-enforced zero-network property, the
   byte budget, docs, publish.
6. **The `EvidenceResolver` port.** `comparanda` defines the port; `rubricator`'s
   `rubricator://analysis/{id}/span/{span_id}` resource is *an* implementation of it. Neither side
   needs the other to build its half — that is what a port is for.
7. **Annotation anchoring**: stable opaque id tuples, `supersededBy` for splits, tombstones instead
   of hard deletes, `aliases` so a `rubricator` re-run that renames a criterion still resolves, and a
   `repairHint` that is stored and never consulted.
8. **Packaging** — subpath exports, tarball checks, the no-DOM test environment for `core`.

### 2.4 Genuinely joint, and small

- The **shared fixture set** (§4) — one owner, one home, both consumers.
- The **request register** (§7) — one table, mirrored issues, one disposition column.
- The **domain vocabulary**. Both repos already write in it. The cheapest possible coordination
  mechanism is that neither repo ever says "items" or "features".
- **The citation verdict vocabulary.** Three spellings are live: `comparanda` ships
  `verified / not-found / drifted / unchecked / unresolvable`, `rubricator` publishes
  `verified / normalised / partial / not-found / empty`, and `rubricator`'s own ADR-0014 mandates
  `exact / normalised / fuzzy / moved / stale / unresolvable`. **The third is accepted and
  `verified` is retired in both** (`comparanda: docs/adr/0014-evidence-and-provenance.md`, amended
  2026-08-22). This is joint and urgent: `rubricator`'s CI currently pins the wrong contract green
  through doctests running under `--doctest-modules`, so the divergence is not merely undetected —
  it is *enforced*.
- **`MatrixProps`.** `comparanda` publishes the type before the matrix component exists, so
  `rubricator`'s interim table and `comparanda`'s eventual `mountMatrix` consume one shape and the
  interim table is deleted rather than refactored (`comparanda: docs/adr/0032-…`).
- **Golden merge fixtures.** `comparanda` authors them (ADR-0033 governs their content);
  `rubricator` runs its merge against them. Key parity is not semantic parity, and these are the
  only thing that catches two implementations that agree by inspection.

---

## 3. The schema-request protocol

`comparanda: skills/comparanda-dev-schema-change/SKILL.md` already writes down a five-step protocol
for a breaking change. This section is the fuller lifecycle it abbreviates, and adds the version
handshake.

### 3.1 How a request becomes a schema change

1. **File in `rubricator` first**, labelled `cross-repo` (the only label either repo's set carries
   for this; there is no `schema-request` label). `rubricator` owns the *justification*;
   it is the only side that knows what becomes impossible without the field. The body must carry:
   the field or fields, **a concrete JSON fragment** (not a description of one), the `rubricator`
   behaviour that is unbuildable without it with the ADR or findings section that requires it, and —
   non-negotiable — **what `rubricator` will do if the request is rejected**. A request with no
   stated fallback is a demand, and a demand cannot be triaged.
2. **Mirror in `comparanda` immediately**, labelled `cross-repo`, cross-linked
   both ways. The `comparanda` issue is the one that decides; the `rubricator` issue is the one that
   records the consequence.
3. **Triage in `comparanda`** against the five tests the schema-change skill already lists — is it
   derived? is it view state? is it a bare null? does it presume a level of measurement? does it
   survive multi-rater? — plus a sixth this document adds:

   > **Does the field let `comparanda` tell that an agent produced the analysis?** ADR-0002 says it
   > must not be able to, except through authorship metadata. `authorKind` and `independence` are
   > legitimate *because* they are authorship metadata and a human panel needs them equally. A field
   > named for the producer rather than the property would not be.

4. **Disposition, always recorded, in the `comparanda` issue**: `accept-v1` / `accept-later` (naming
   the migration it will cost) / `reject` (with the reason) / `needs-shape` (bounced back). A
   rejection closes with a comment, and the `rubricator` mirror records the fallback actually taken.
   Silence is not a disposition and does not pass Gate 2a.
5. **Land in `comparanda`**: version bump, migration registered even if a no-op, migration tested
   round-trip, JSON Schema regenerated, both fixtures still valid, and **the messy fixture exercises
   the new field** — the clean one will not find the bug.
6. **Publish** the versioned artifact at its immutable path.
7. **`rubricator` bumps its declared emit set**, re-pins its vendored copy, and adds a fixture that
   exercises the new field.

Steps 1–4 are cheap and are the ones that must not be skipped. Steps 5–7 are ordinary release work.

### 3.2 Who files what, in one line each

| Artifact | Repo | Filed by |
|---|---|---|
| The request, with fragment, justification and fallback | `rubricator` | `rubricator` |
| The mirror, with the disposition | `comparanda` | `rubricator` opens it; `comparanda` decides in it |
| The schema PR, migration and fixture update | `comparanda` | `comparanda` |
| The published artifact | `comparanda` | `comparanda` |
| The vendored copy, emit-set bump and conformance fixture | `rubricator` | `rubricator` |

### 3.3 The version handshake

> [!IMPORTANT]
> **Amended 2026-10-12, at the v1 freeze** (#167): `comparanda`'s version is **one integer**, `schemaVersion`, not `MAJOR.MINOR`. The schema is closed (`additionalProperties: false`), so an older reader cannot load a document carrying a field it does not know: there is no MINOR such a reader could accept. Every schema change is therefore a version bump with a registered migration step, a no-op one for an additive change. What survives below unchanged: `rubricator` declares an explicit set, emits the lowest version that expresses the document, and vendors pinned copies. Read "MAJOR" below as "a version" and the MINOR clause as superseded.

- **`comparanda` publishes versions; `rubricator` declares a set.**
- Version is `MAJOR.MINOR`. **MAJOR** = anything a v(N-1) reader cannot load without migrating —
  a removal, a rename, a narrowing, a required addition. **MINOR** = additive and optional only.
  This split is what makes the `1.0.0-rc` shortener in §6 safe.
- Each version is published as an **immutable file at a versioned path**, never mutated after
  release, alongside a mutable `latest` pointer that nothing in `rubricator` is allowed to resolve at
  runtime.
- **`comparanda` reads a range**: any version for which the migration harness holds a composed chain
  to current. That is the harness's entire purpose.
- **`rubricator` declares a set, not a range** — an explicit module constant such as
  `EMITS = {"1.0", "1.1"}`. A set, because a range silently claims a version nobody tested, and a
  MINOR-additive change would then have `rubricator` emitting fields an older `comparanda` build
  drops on load, with no error anywhere.
- **`rubricator` emits the lowest version that expresses the analysis**, not the newest. A document
  that uses no v1.1 field is emitted as v1.0 and is therefore readable by the widest set of
  `comparanda` builds. Emitting the newest by default is the single easiest way to make documents
  gratuitously incompatible.
- **`rubricator` vendors** the JSON Schema files for every version in `EMITS`, pinned by content
  hash, and serves them through `rubricator://schema/comparanda/{version}`. Vendored, not fetched:
  the connector must work with no network, and no tool may make a network call. The dependency
  becomes a build-time copy, which is also why there is no circular dependency to worry about.
- **A scheduled `rubricator` CI job** compares the vendored set against the published `latest` and
  opens a PR when it is behind. That job **warns; it never fails a build.** A red build because
  someone else released is a coordination tax with no safety benefit.
- A **MAJOR** bump is a coordinated event: mirrored issues, `comparanda` release, then a `rubricator`
  release that *adds* the new version to `EMITS`. Dropping the old version is a separate, later
  release after a stated deprecation window — never the same one.

---

## 4. Shared fixtures — where they live

Both BRIEFs call fixtures a shared asset. Both are right, and they mean two different things by it.
The recommendation resolves that first, because most of the difficulty is in the conflation.

### 4.1 The split

- A **`comparanda` example** is a *finished analysis document*: subject, alternatives, criteria,
  measures, missing cells with reasons, evidence references, annotations. It is an **output**.
- A **`rubricator` eval fixture** is an *input plus an expected output*: a corpus of public-domain
  source documents, a question, and a gold matrix — including cells where the evidence is
  deliberately absent, which is what the refusal-to-guess arm tests. The corpus is not a comparanda
  concept at all.

They overlap in exactly one object: the finished analysis document.

### 4.2 The recommendation

**Analysis-document fixtures live in `comparanda: examples/`, owned by `comparanda`, and are
vendored into `rubricator` at a pinned tag by the same mechanism that vendors the schema.**

- `comparanda: examples/languages.json` — clean, complete, tidy.
- `comparanda: examples/relocation.json` — deliberately messy: all missingness reason codes, an
  inapplicable group-pair block, multi-rater disagreement on at least three cells, mixed levels of
  measurement, a stale evidence reference, three annotation threads.

**Corpora and gold sets live in `rubricator`**, in its test fixtures, and `comparanda` never sees
them.

**The join, and the anti-drift rule:**

> **Any fixture, in either repository, that is a comparanda document must validate in that
> repository's CI against a pinned schema version.** That is the only mechanism required. It does not
> need a third repo, a shared package, or a release train.

**The one shared editorial decision:** both repositories use the same public domains, so that the
end-to-end demo tells one story. `rubricator`'s corpus is built toward the **relocation** subject
specifically, so that the agent's output can be compared cell-by-cell against `comparanda`'s
hand-authored messy fixture on an identical frame. That comparison is the strongest evaluation
available to either project, and it costs nothing beyond agreeing on the subject. Source documents
must be genuinely public — government open data and similar — with the licence recorded per document
in the corpus manifest.

### 4.3 Why not the alternatives

- **A third fixtures repository.** Adds a release to coordinate, and creates a place where a fixture
  can be schema-invalid with nobody responsible for it. At two repos and this scale it is pure
  overhead.
- **Fixtures owned by `rubricator`.** Inverts ADR-0002. The owner of the format must own the corpus
  of the format, or the corpus drifts from the format — and the direction of the code dependency
  already tells us which way that goes.
- **Duplicated in both.** They will diverge within one schema bump, and the divergence will surface
  as a mysterious demo failure rather than as a diff.

### 4.4 The messy fixture is now a falsification fixture, and it is shared

*(Added 2026-08-22.)* `relocation.json` gains one property that changes what it is for: it
**declares a measurement scale and a missingness code that neither repository's v1 implements.**
Each side runs one integration test against it, asserting the document loads, validates, dominates,
screens and renders by degrading through `broader`, and that **exactly two** degradation records
surface with the exact axes. If both tests are green, every declaration seam in both repositories
exists (`comparanda: docs/adr/0030-…`). If either cannot be written, the declaration architecture is
prose.

It stays authored in `comparanda` — §4.2's recommendation is unchanged — and is vendored, not
forked. A fixture that exists twice is a fixture that disagrees with itself.

**Golden merge fixtures live here too.** Reconstituting one `Analysis` from N per-contributor files
is `rubricator`'s code in v1 (`comparanda: docs/adr/0006-…`, amended), so the only defence against a
later TypeScript port drifting from it is a set of fixtures — inputs plus the byte-exact merged
output — authored in `comparanda` and run by both. Key parity between the two schema artifacts
cannot see a semantic disagreement about ties; this can.

---

## 5. Failure modes if the gates are ignored

### 5.1 v1 froze with the per-assertion fields in it — settled

`authorKind`, `independence`, `perturbation` and the analysis-level `procedure` record were the
**per-assertion** requests this section once warned about. All of them are in v1: the author kind
as `Author.kind` (`src/core/schema/provenance.ts`), `independence`, `perturbation` and
`procedureId` on each assertion (`src/core/schema/values.ts`), and the analysis's `procedures`
list (`src/core/schema/analysis.ts`). No stored analysis needs a migration with a guessed default.

`independence` is **optional with no default**, and absent means **unknown independence**:
everything downstream treats unknown as not-independent. `rubricator` is to write it whenever it knows
it, either from the caller or derived from a `procedure`, and never to invent it; its side is
tracked in [thorwhalen/rubricator#118](https://github.com/thorwhalen/rubricator/issues/118). An earlier
draft defaulted it to `independent`, the least cautious rung, and that default was removed for the
reason below.

Why the field exists: without it, **every agreement statistic is uninterpretable**. Nobody can say
whether a given Krippendorff's alpha was computed over five raters or over five draws of one model.
Five draws of one model must never render as five raters, and after the fact there is no way to
find out which it was. This is the hazard `comparanda: docs/adr/0011-collaboration.md` names for
multi-rater, arriving through the `rubricator` door instead of the multi-rater door. An optimistic
default would recreate it silently, which is why the absence is kept and read as "unknown".

### 5.2 `rubricator` builds against no schema at all, rather than against a sketch

The requests never become concrete, and `comparanda` ends up triaging prose.

Concretely: `criteria_set` is specified to **reject any criterion missing a required definition
field** — objective, question, level, preference, attribute type, anchors at 1/3/5 for ordinal,
evidence rule, missing rule, exclusions. If that list exists only in a findings table when
`comparanda` writes the criterion type, `comparanda` ships a free-text description because that is
the reasonable default, and `rubricator`'s most important validation tool has nowhere to write.

The cost: `criteria_set` degrades to a lint over free text; the honesty guarantee stays expressible
only at the cell level, which is the wrong level — it is *defined* by the criterion and merely
*exercised* by the cell; and the fix is a MAJOR schema bump plus a rewrite of the criteria tools and
the `propose-criteria` prompt.

### 5.3 The demo is attempted before the fixture rule is in force

Both repositories build a `relocation` example independently, and they do not agree.

Concretely: `comparanda` hand-authors a messy fixture using the missingness codes as currently
published; `rubricator`'s gold set uses the renamed codes from the ADR-0009 amendment plus the
requested `insufficient_evidence_to_discriminate`, which is the negative case of its pairwise
escalation rule. Neither document validates against the other side's schema version.

The cost is small in engineering and large in confidence: the demo fails at the boundary, and the
failure looks like an agent bug. Someone spends a day or two inside the scoring loop before anybody
diffs the two code sets. One CI check prevents it entirely.

*(Honourable mention, cheap to avoid: if `rubricator` declares a version **range** rather than a set,
a MINOR-additive `comparanda` release makes `rubricator` start emitting fields that an older
`comparanda` build silently drops on load. No error is raised anywhere, and the missing data is
discovered by a reader noticing a blank cell.)*

---

## 6. The critical path

From today — both repositories documentation-only — to a first end-to-end demo: **an agent produces
an analysis; `comparanda` renders it.**

Everything in §2.2 and §2.3 runs beside this chain. These are the links that genuinely block.

*(Links 1–4 rewritten 2026-08-22; the original wording assumed no schema code existed.)*

1. **`comparanda` records the request dispositions** (Gate 2a) — a reading, not a feature — joining
   with **`rubricator` freezing its tool surface and closing the request set** (Gate 1). Still the
   only place the two repositories must wait on each other before the end.
2. **`comparanda` lands the declaration substrate and the freeze-critical fields**:
   `Resolution` / `Degradation`, criterion-scoped missingness, the opened `Reduction`,
   `Measurement.scale` and `anchors`, the persona fields, the rendition fields, the reconciled
   verdict vocabulary, cell-key uniqueness, and the validation families. **Every one is a migration
   after the freeze and a line before it.**
3. **`comparanda` writes `scripts/emit-json-schema.ts`** and emits both artifacts. *A link nobody
   costed:* this was assumed to exist and does not, so `prepublishOnly` fails today.
4. **`comparanda` hand-authors `relocation.json`** as the falsification fixture (§4.4), validates it,
   and proves ADR-0030 with the two-degradation test. Blocking, because it is the only thing that
   proves the seams exist rather than being described — and it is the demo's gold document. Then
   **`comparanda` publishes the versioned artifacts** and tags a release. **Gate 2b.**
5. **`rubricator` swaps `SketchSchema` → `PublishedSchema("1.0")`**, works the sketch/published diff,
   vendors the artifact, declares `EMITS = {"1.0"}`.
6. **`rubricator`'s `measures_write`, `analysis_validate` and `check_citations` write real cells
   against the real schema.** Everything upstream of these — corpus, search, traversal, prompts, the
   tool surface — is already finished in parallel.
7. **The connector runs end-to-end on the relocation corpus** and emits a document that validates
   with `strict=true`. *First half of the demo.*
8. **`comparanda` core loads that document** — validation plus the minimum view state. A slice of
   Phase 2, not all of it.
9. **`comparanda` view renders the matrix** with one encoding and the missingness treatment. A slice
   of Phase 3, not all of it.
10. **Demo.** Then Gate 3 turns the demo into a standing check.

**What was added to this path on 2026-08-22, and what was removed.** Added: the emission link, and
the field work in link 2. Removed: nothing — but the *demo's `comparanda` surface* shrinks further
than shortener 2 below anticipates, because v1's encoding is `text-only`
(`comparanda: docs/adr/0032-…`). The render slice is now load, validate, matrix, text, and
missingness announced from the vocabulary's own `means` string. No palette is on this path at all.

Ten links, of which 1 → 2 → 3 → 4 → 5 → 6 → 7 → (8 ‖ 9) → 10 are serial.

### What shortens it

1. **Publish `1.0.0-rc` at step 4 covering only the demo's field set.** This is the single largest
   shortener. It is safe *because* of the MAJOR/MINOR split in §3.3: everything omitted is
   additive-optional and costs a MINOR bump, not a migration — provided the expensive-to-retrofit
   shapes are in the rc, namely per-assertion structure, missingness reason codes, criterion
   `preference` and `range`, and the `rounds` field. Those four are the freeze; the rest is not.
2. **Cut the demo's `comparanda` surface to a render slice.** Steps 8 and 9 are the largest optional
   bulge on the chain. A demo needs load, validate, matrix, one encoding, and missingness
   distinguishable without colour. It does not need saved views, dirty state, reorder, grouping, the
   detail panel, the blended encoding or the standalone build — all of which are Phase 2/3/5 work
   that can land after the demo without changing it.
3. **The schema sketch removes steps 1–4 from `rubricator`'s chain entirely** (§2.1). Without it,
   `rubricator`'s chain begins where `comparanda`'s ends and the whole path roughly doubles. This is
   already assumed above; it is listed because it is the assumption that would be quietly dropped
   under pressure.
4. **Hand-author the demo document before the schema code exists.** Writing `relocation.json` in the
   domain-model vocabulary is `comparanda: BRIEF.md`'s own first deliverable, and it de-risks step 2
   by finding the expressiveness problems before the zodal code is written rather than after.
5. **Run steps 8 and 9 against the hand-authored fixture, in parallel, before the agent output
   exists.** The demo decomposes into two independently demonstrable halves — *the renderer renders a
   messy analysis* and *the agent produces a valid one* — and only their join needs both repositories
   at once. Proving each half early means the join is a five-minute event rather than a debugging
   session.

### What does *not* shorten it

Starting `rubricator`'s deployed agent runtime, or `comparanda`'s standalone single-file build.
Both are real deliverables and neither is on this path. So is the CLI, and so is Phase 4
collaboration beyond what the schema already accommodates.

---

## 7. The request register

The original seven requests, as filed by `rubricator`'s Phase 0 research. This table is the Gate 2a
checklist; the disposition column is filled in by `comparanda`, in the mirrored issues, and nowhere
else. **Nine further requests were filed on 2026-08-22 and live in §7.3**; the checklist is both
tables together.

| # | Request | Why it is expensive later | Disposition |
|---|---|---|---|
| 1 | Criteria carry a **structured definition** — objective, question, scale anchors, evidence rule, missing rule, exclusions — not free text | The honesty guarantee is *defined* by the criterion and only *exercised* by the cell; free text puts it at the wrong level and `criteria_set` has nowhere to validate | `accept-v1` |
| 2 | Criteria sets are **versioned**; every measure records the criterion version it was scored against | Without it, a redefinition mid-analysis produces columns scored against different rubrics, invisibly. Cheap now, impossible to retrofit honestly | `accept-v1` |
| 3 | Criteria carry **provenance**, and **rejected** criteria with reason codes ship with the analysis | The criteria-level application of the discipline the schema already applies to values and to missing cells | `accept-v1` |
| 4 | Assertions carry `authorKind`, `independence`, `perturbation`; analyses carry a `procedure` record; `mode` joins the reduction enum | Per-assertion, therefore the ADR-0011 migration hazard exactly. `independence` is the most important field in this table | `accept-v1` |
| 5 | Evidence references carry `stance` and `sourceType`, plus `derivedFrom`, `quoteHash` and a tool-written `check` | Contradicting evidence is currently unrepresentable and therefore uncountable — the most damaging citation failure available in a decision matrix | `accept-v1` |
| 6 | Confirm the criterion **`preference`** (direction) field | Independently required by `comparanda`'s own research (findings #4, #5): dominance and screening are undefined without a direction | `accept-v1` |
| 7 | A `missing` reason for `insufficient_evidence_to_discriminate` | The negative case of the pairwise escalation rule has no existing code, so it currently collapses into a catch-all — which is the thing the missingness ADR exists to abolish | `accept-v1`, as a **declaration** rather than a core member (ADR-0030) |

Requests 1, 2, 3 and 6 are criterion-shaped; 4 is assertion-shaped; 5 is evidence-shaped; 7 is a
single enum member as filed — though it lands as a declaration instead, see below. Only 4 and 5
carry real design weight for `comparanda`; the rest are field
additions once the shape is agreed. That distribution is worth knowing before triage starts, because
it means Gate 2a is a short meeting and two long ones, not seven long ones.

**Dispositions recorded 2026-08-22.** Requests 1–6 are satisfied by the shipped schema and are marked
`accept-v1` on that basis; a disposition is a reading of what the schema now does, not a promise.
Request 7 is `accept-v1` in a different shape from the one asked for: under ADR-0030 an
`insufficient-evidence-to-discriminate` code is a `MissingCodeDeclaration` row *in the document*
with `broader: 'indeterminate'`, which is **zero code changes in either repository** rather than a
new core enum member. That is the whole argument for opening the vocabulary, arriving as its first
worked example.

### 7.1 The eighth item, which is not a request — the missingness rename

Not in the register because `rubricator` did not ask for it: `comparanda`'s ADR-0009 amendment
(`comparanda: docs/adr/PENDING-ACTIONS.md` Tier 1 item 3) **renames two reason codes** — `pending` →
`deferred` and `unknown` → `indeterminate` — and adds `not-evidenced`, taking the core set from five
to six. It is marked `decision-needed` in `comparanda` precisely because the rename is contested.

**It is the largest un-tracked cross-repo consequence in this plan.** `rubricator` writes `pending`
and `unknown` throughout its own ADR drafts: the resume semantics of its durable-partial-analysis
ADR are keyed on `not-assessed` / `pending` / `unknown`; the honesty rule of its scales ADR is
"no citable span ⇒ `unknown`"; and two of its evaluation metrics are named for the code
(`unknown_preference_rate`, `low_confidence_laundering_rate`, and the degenerate-agent counter-metric
for an agent that always returns `unknown`). If the rename lands after `rubricator` has written those
ADRs, prompts and metric names, the cost is a prompt change and a metric rename in the companion
repo — which is exactly the cost ADR-0009's own amendment text cites as the reason to decide now.

**The rule:** the rename is settled inside Gate 2a (it is one of the six field-shaping entries), and
`rubricator` must not write a code literal into a prompt, an ADR or a metric name before that
disposition is recorded. `rubricator` carries **one issue** tracking the outcome, linked from the
`comparanda` ADR-0009 issue, whose job is to sweep the code names through its ADRs, prompts and
metric names once the rename is decided either way. Note also that the codes travel *inside* the
document with `broader` and the `structural` / `terminal` flags, so nothing in `rubricator` may
`switch` on a literal code — which is what makes the sweep a rename and not a redesign.

### 7.2 Mirror-issue keys must not collide

The mirrored `comparanda` issue for each request needs a key that is unique across the **whole**
`comparanda` roadmap, not just within the cross-repo epic. `comparanda`'s schema epic already
contains an issue keyed `schema-criterion-preference` (the implementation of the field). A mirror
issue reusing that key makes every `{{comparanda:schema-criterion-preference}}` reference from
`rubricator` ambiguous, and it will resolve to whichever the tooling saw first. Prefix the mirrors —
`request-criterion-preference`, `request-assertion-independence`, and so on — and make the
`rubricator` side's `{{comparanda:…}}` placeholders match, exactly.

### 7.3 Requests 8–16, filed 2026-08-22, requests 17 to 19, filed 2026-10-30, requests 20 and 21, filed 2026-11-23, and requests 23 and 24, filed 2026-12-05

Nine further requests follow from the nine decisions settled on 2026-08-22. Same protocol, same
disposition vocabulary. Six of them **block before the freeze**, which is the whole reason they are
filed as a batch rather than discovered during implementation.

| # | Request | Blocking? |
|---|---|---|
| 8 | `Author.principalId`, `Author.actingAs`, `Author.attestation`; `effectiveIndependence`, `distinctPrincipals` | yes — contributor identity and the per-contributor file layout depend on it |
| 9 | `EvidenceRef.renditionId`; a `Rendition` record with `originalLocator`, `originalSha256`, `normaliserId`; rename `quoteHash` → `excerptHash` (it hashes *our excerpt*, a third thing) | yes |
| 10 | Reconcile the **three live verdict spellings** onto `exact / normalised / fuzzy / moved / stale / unresolvable`, mapping `drifted` → `moved` / `stale` and retiring `verified` | yes — and `rubricator`'s CI enforces the wrong one today |
| 11 | `Reduction` → `z.string()` plus `ReductionDeclaration` plus `Analysis.reductions` | yes — one line now, a migration later |
| 12 | Uniqueness on `(alternativeId, criterionId, measure)`; `getCell` delegates to `cellIndex` | yes — a live bug the moment merges land |
| 13 | `Measurement.scale` (optional, never defaulted), `Measurement.anchors` (an `AnchorSet` carrying `requires`), `Analysis.scales` | yes |
| 14 | `Criterion.missingCodes` overlay; the `MissingnessVocabulary` facade | no — analysis scope works in v1 |
| 15 | `validateAnalysis` takes injected rule families; `ValidationProblem` gains `family`, `fix`, `ruleId` | yes |
| 16 | `Suggestion.proposed` typed as a partial `Assertion` — it is `z.unknown()` today, so no honesty rule can reach suggestion mode | no — before suggestions ship |
| 17 | `Assertion.confidence`: optional, a closed ordinal enum `high \| medium \| low` carrying the evidence-quality glosses as its description; never numeric, never named or modelled as `certainty` | no — additive and optional; a v1 document reaches v2 by a registered no-op step |
| 18 | `Measurement.neutral`: optional `ScalarValue`, ordinal only and one of the declared `levels` (as landed; the filed text also allowed inside `range`, but an ordinal scale must list its levels), so the detail panel's diverging bar can be centred on a declared neutral (ADR-0010) | no — additive; landed in version 2 |
| 19 | `rejectedCriteria[].reasonCode` carries the five codes of the companion's ADR-0016 (`merged-into`, `means-objective`, `not-controllable`, `no-discrimination-expected`, `user-rejected`) | no — additive. Landed 2026-11-09 as four new codes, `merged-into` being the shipped `merged`; the companion keeps its `other` workaround until the `schema-v2` tag is cut |
| 20 | `PageRegionSelector` states its units: `rect` in fractions of the page's width and height (a box within 0..1), `page` counting from 0 | no — `rubricator` enforces both on its own writes already |
| 21 | `Assertion.dependsOn`: optional, an array of criterion ids (`[]` = asked, none), each naming another criterion of the same analysis | no — additive and optional; a v2 document reaches v3 by a registered no-op step |
| 22 | `Analysis.savedViews` (shared and locked views) and `Analysis.viewSequences`, both optional; personal views never enter the document | no — additive and optional, in schema version 3; `rubricator` need not emit them |
| 23 | `PageSelector{index, label}` (a 0-based index and the printed label) and `FragmentSelector{value, conformsTo}` in the stored selector set | no — additive and optional, in schema version 4; **landed** ([#403](https://github.com/thorwhalen/comparanda/issues/403)) |
| 24 | `Rendition.agentProduced`: optional, `{reasons: string[]}`, the ADR-0015 agent-produced marker on a source record | no — additive and optional, in schema version 4; **landed** ([#404](https://github.com/thorwhalen/comparanda/issues/404)) |
| 25 | page numbers are non-negative whole numbers and `PageSelector.label` is non-empty, in schema version 5 ([#408](https://github.com/thorwhalen/comparanda/issues/408)) | no — `rubricator` pins an earlier version, which stays readable; a tightening it meets when it moves to 5 |

**On request 17.** Filed after the other sixteen, on the owner's decision of 2026-10-30
(`rubricator#258`, resolving `rubricator#126`). `confidence` was prescribed by `rubricator`'s
ADR-0006 and made enforceable by its ADR-0012, and its prompts already ask the model for it, but the
published contract had no slot for it on the assertion, so a written value was dropped in silence.
The glosses: `high` is directly supported by the cited source, `medium` is inferred from adjacent
evidence, `low` is plausible reasoning with little support. It is evidence quality and not model
certainty, which is why it is a three-level ordinal and not a number: a number would invite the
proper-scoring-rule computation that ADR-0012 exists to prevent. It is optional with no default,
because absent means "none recorded" and a default level would be a claim nobody made. The
shipped schema can already store `confidence` as a *measure*; the mirror issue
([#307](https://github.com/thorwhalen/comparanda/issues/307), key `request-assertion-confidence`)
carries the question of how the field and the measure relate. Disposition: `accept-v2`, **landed 2026-11-09** ([#307](https://github.com/thorwhalen/comparanda/issues/307)): `SCHEMA_VERSION` is 2, with a registered no-op step from 1. The field is evidence quality and the measure is a quantity an analysis scores; both may coexist, the view reads the measure (docs/domain-model.md), and no validator rule joins them. The artifact is now `schema/comparanda.v2.json`.

**On request 18.** Decided in #184 (2026-10-30): schema v1 is not bumped for the neutral level alone. It is queued for the next schema version, as an additive optional field with a no-op migration step, mirrored by [#311](https://github.com/thorwhalen/comparanda/issues/311) (key `request-measurement-neutral`). `target` is not a neutral and a range midpoint is the undeclared midpoint ADR-0010 forbids, so the panel keeps drawing an uncentred bar, and says so, until a measurement declares one. Disposition: `accept-v2`, **landed 2026-11-09** ([#311](https://github.com/thorwhalen/comparanda/issues/311)): `Measurement.neutral` is an optional `ScalarValue`, ordinal measurements only and one of the declared levels (`validateMeasurement` refuses the rest, with the same `valueRefusal` an assertion's value meets); the detail panel's level bar centres on it, padding the shorter side with an empty gap, and says "Centred on the declared neutral level N", and keeps "Not centred" where none is declared. Rides schema version 2 (no tag until this lands, which completes the three).

**On request 19.** Filed on the owner's decision of 2026-10-30 (`rubricator#259`), mirrored by [#315](https://github.com/thorwhalen/comparanda/issues/315) (key `request-reject-reason-codes`). The companion's ADR-0016 has a closed reject vocabulary that is not the shipped `reasonCode` set, and request 3 (#63) closed on the shipped one. Until the set is extended the companion writes `reasonCode: other` (a merge as `merged` with `mergedIntoId`) and prefixes `reason` with its code, so nothing is lost and the move is mechanical. `merged-into` and `merged` name one thing, which #315 asks this repository to spell once. Disposition: `accept-v2`, **landed 2026-11-09** ([#315](https://github.com/thorwhalen/comparanda/issues/315)): `reasonCode` gains `means-objective`, `not-controllable`, `no-discrimination-expected` and `user-rejected`. `merged-into` is spelled `merged`, as shipped, with `mergedIntoId` naming the target: the companion maps its `merged-into` to `merged` and drops its `other`-with-a-prefix workaround for the other four. `no-discrimination-expected` (the decider cares, but before any scoring nothing suggests the alternatives could differ on it) stays distinct from the shipped `not-discriminating` (the scores turned out not to separate them); every code carries its gloss as the field's schema description. The companion's `serves` (the objective a `means-objective` reject serves) has no field here: it is kept in `reason`. The companion's mapping cannot move to the new codes until the `schema-v2` tag is cut. Rides schema version 2 (no tag until #311 lands).

**On request 20.** Filed from `rubricator#198` (2026-11-23), mirrored by [#387](https://github.com/thorwhalen/comparanda/issues/387) (key `request-page-region-units`). `src/core/schema/evidence.ts` documents `rect` as fractions of the page, so a box survives a re-render at another DPI, but the schema takes any number, and nothing states whether `page` counts from 0 or 1. `rubricator` now refuses a box outside 0..1 and reads `page` as 0-based, like its profile's own `PageSelector`. The request is that the contract states both: two doc-comment lines at least, or bounds in the schema, which is a version decision for this repository. Disposition: the doc comments now state both (unit 0..1, page 0-based) and the schema is unchanged; stricter bounds stay a separate version decision.

**On request 21.** Filed from `rubricator#170` (2026-11-23), mirrored by [#390](https://github.com/thorwhalen/comparanda/issues/390) (key `request-assertion-depends-on`). `rubricator`'s score-cell v2 asks, for every cell, which other criteria could change its level; a non-empty answer is a preference-dependence signal, and the step-6 review reads it as a double-counting candidate. The assertion is closed, so until a schema version carries the field `rubricator` emits it beside the cell, as it did `confidence` before request 17. Referential integrity (no unknown id, no self-reference) is enforced by `rubricator` on write and by comparanda in `validateAnalysis`. Disposition: `accept-v3`, **landed** ([#390](https://github.com/thorwhalen/comparanda/issues/390)): `SCHEMA_VERSION` is 3, with a registered no-op step from 2, `Assertion.dependsOn` is optional (`[]` = asked, none), and the validator's `depends-on-resolves` rule (ADR-0031, a schema-family error) refuses an id that is not a criterion of the analysis or is the cell's own. The artifact is now `schema/comparanda.v3.json`; the `schema-v3` tag and release were cut on 2026-12-04, after #384 landed.

**On request 22.** Raised here, not by `rubricator` (#384, following #291): ADR-0007 clause 3 says a lock travels in the mailed file, which needs the views to be in the document. Two optional fields on `Analysis`, `savedViews` (shared or locked views of this analysis, each carrying its arrangement and history) and `viewSequences` (named walks over them), with the validator rule `saved-views-resolve` (ADR-0007: no personal view, only this analysis's views, a sequence is of this analysis; a step whose view is gone renders as a broken step, as ever). The shapes moved to `src/core/schema/views.ts` and are re-exported from where they were, so no caller moves; the arrangement's objects are closed like every other object in the artifact. They joined version 3 before it was tagged, so no further step is registered. `rubricator` neither reads nor writes them; a producer that does not know them leaves them out and the document stays valid. Disposition: `accept-v3`, **landed** ([#384](https://github.com/thorwhalen/comparanda/issues/384), schema step).

**On request 23.** Filed from `rubricator#173` (2026-12-05), mirrored by [#403](https://github.com/thorwhalen/comparanda/issues/403) (key `request-page-selector-and-fragment`). `rubricator`'s locator profile (its ADR-0014) has a `PageSelector{index, label}`, both fields required because a journal PDF shows "iv" at index 3, and a `FragmentSelector{value, conformsTo}` as its sanctioned extension point. Neither has a lossless slot in the stored set: `PageRegionSelector` has a `page` (0-based since request 20) and no label, and nothing stores a fragment. Until the contract has them `rubricator` refuses to store both, naming the request. The request also raises two small things: `PathSelector` could be dropped (alignment only), and whether a line range's `contentHash` should travel in the fragment. Disposition: `accept-v4`, **landed** ([#403](https://github.com/thorwhalen/comparanda/issues/403)): `SCHEMA_VERSION` is 4, with a registered no-op step from 3. `PageSelector{index, label}` (both required; `index` 0-based) and `FragmentSelector{value, conformsTo?}` (`conformsTo` optional, as in the W3C model) join the stored `Selector` union; `PageRegionSelector` is unchanged. The two side questions, decided as recommended (the owner's rule of 2026-12-04): `PathSelector` stays (dropping it breaks documents that carry one; `rubricator` already refuses it on write), and `contentHash` stays on `LineRangeSelector` and does not travel in the fragment. The artifact is `schema/comparanda.v4.json`; the `schema-v4` tag is cut once request 24 has landed in the same version.

**On request 24.** Filed from `rubricator#200` (2026-12-05), mirrored by [#404](https://github.com/thorwhalen/comparanda/issues/404) (key `request-rendition-agent-produced`). `Rendition` is closed and has no slot for the agent-produced marker that `rubricator`'s ADR-0015 asks for, so a reader of an exported analysis cannot tell a re-ingested agent summary from a fetched source; `rubricator` keeps the marker beside the rendition meanwhile. Only the marker is asked for: whether normalisation cleaned the text and the chunk spans are retrieval plumbing. Disposition: `accept-v4`, **landed** ([#404](https://github.com/thorwhalen/comparanda/issues/404)), in the same version as request 23 (no second bump): `Rendition.agentProduced` is optional, `{reasons: string[]}`, absent meaning not marked and never defaulted; the registered no-op step from 3 now describes both. Not added, as asked: the normalisation and chunk fields. The `schema-v4` tag is cut after this merge, once both requests are in.

**On request 25.** Raised here ([#408](https://github.com/thorwhalen/comparanda/issues/408)), not by `rubricator`. Version 5 requires non-negative whole page numbers on `PageRegionSelector.page` and `PageSelector.index`, and a non-empty `PageSelector.label`; the step from 4 keeps a selector that broke these as an opaque `FragmentSelector`. When `rubricator` adds 5 to the versions it emits, it must hold its own writes to the same rule. No mirror issue has been filed there.

**On request 13's "never defaulted".** A default of `'ordinal-1-5-anchored'` would silently stamp a
criterion authored today as ratio-decreasing-with-a-range — which validates with zero problems on
the shipped build — as a 1–5 ordinal, and a resolver would then hand back an interpreter that
rejects `4200` and forbids a mean that is perfectly legal on a ratio level. An absent `scale` means
"Stevens, as declared by `level`, `preference` and `range`", which is what it meant before the field
existed. This is the kind of thing a register exists to state once.

**On request 12.** `cellIndex()` builds a `Map` — last wins. `getCell()` uses `Array.find` — first
wins. One document, two readers, two answers. Benign only while nothing writes documents, which
stopped being true when the team went into v1.

---

## Related reading

- `comparanda: skills/comparanda-dev-schema-change/SKILL.md` — the schema PR checklist and the five
  before-you-add-a-field tests. This document extends its cross-repo section; it does not replace it.
- `comparanda: docs/adr/0030-declarations-resolution-and-reported-degradation.md` — the declaration
  substrate every open vocabulary in the contract is built on.
- `comparanda: docs/adr/0031-boundary-validation-honesty-and-completeness.md` — the two rule
  families, and why honesty can never be suppressed.
- `comparanda: docs/adr/0032-text-only-encoding-and-the-matrix-props-contract.md` — v1's encoding,
  and the `MatrixProps` type published before the matrix.
- `rubricator: docs/research/findings-method.md` — the tool surface and the request table.
- `comparanda: docs/research/findings-terminology.md` — findings #4, #5 and #11, which are why the
  criterion `preference` request is a confirmation rather than a new ask.
