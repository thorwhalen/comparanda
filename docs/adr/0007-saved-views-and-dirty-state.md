# ADR-0007: Saved views are named snapshots with explicit, visible dirty state

- **Status:** accepted
- **Date:** 2026-08-18

## Context
Arranging a large matrix to make a point is real work, and it should be nameable, re-openable and
shareable. But an auto-saving view silently rewrites the arrangement someone else is reading.

## Decision
A **view** is a named, saved snapshot of view state: alternative order, criterion order, grouping,
selection, active encoding, sort, and any filter. Full CRUD: create (with a name), load, rename,
update, delete.

**No autosave.** Editing while a saved view is loaded produces a *modified* state that is not
written back until explicitly saved. The UI must make the distinction unmissable — a persistent
"Modified" marker next to the view name, with `Save`, `Save as new`, and `Revert` available from
where the marker is. The moment state diverges from the loaded view, the indicator appears.

There is always an implicit unsaved working state, so a user who never saves anything is never
blocked or nagged.

Views are addressable — loading one should be expressible in a URL so an arrangement can be sent
to somebody. In standalone mode this is a fragment; in connected mode a shareable link.

## Consequences
The interaction is familiar (it is how design tools and query editors behave) and it protects the
shared artifact from drive-by mutation. It costs a dirty-state comparison on every view-state
change: compare structurally against the loaded snapshot rather than tracking a boolean, so that
undoing a change back to the original correctly clears the marker.

## Amendments

### 2026-08-21 — `AxisOrder`, locked views, per-dimension revert, and view sequences

- **Status:** accepted
- **Date:** 2026-08-21
- **Deciders:** Thor Whalen

This section adds to the Decision above and corrects one thing the Decision could not have known:
what "order" is. The Context and the Consequences stand as written, and every clause of the
Decision stands — no autosave, full CRUD, the unmissable marker, the implicit working state,
addressability. The evidence is the prior-art survey in `docs/research/findings-terminology.md`
§ 6.1 and the ordering work in `docs/research/findings-visualisation.md` § 1.4 and summary row 5.

**1. Order is an `AxisOrder`, and dirty-state ignores `provenance`.** ADR-0025 replaces the bare
permutation this ADR assumed: the alternative order and the criterion order are each
`AxisOrder = { order, provenance, constraints }`, where `provenance` discriminates `authored`,
`manual`, `sorted` and `seriated` (carrying method and parameters in the seriated case) and
`constraints` holds pins and locked runs.

**Dirty-state compares `order` and `constraints`, and ignores `provenance`.** The reason is not
economy, it is correctness: `provenance` records *how* an arrangement was arrived at, not what the
arrangement is, so a re-run of seriation that lands on the identical order would otherwise mark a
clean view modified. A marker that fires on a change nobody made is a marker people learn to
ignore, which costs this ADR its entire protection. `provenance` is still saved with the view and
still restored on load — it is what lets the UI answer "why is it in this order" — it is simply not
part of the comparison.

This generalises. The comparison is over the **arrangement**, never over the derivation. Any field
added later that records how a state was reached rather than what it is is excluded on the same
grounds, and the exclusion is declared in the view-state schema rather than hand-maintained in the
comparison function.

**2. Dirty-state is a set of dimensions, and revert is per dimension.** The Consequences already
require a structural comparison rather than a boolean. Make its result first-class: the comparison
returns **the set of view-state dimensions that differ** from the loaded view, and the "Modified"
marker is that set being non-empty. One computation, two uses.

Each differing dimension gets its own **Revert**, alongside the whole-view `Revert` this ADR
already specifies — revert the criterion order without losing the grouping you spent ten minutes
building. This is Figma's per-property revert [3] applied to view state, and the marker names which
dimensions differ rather than only that something does.

The dimensions are those the view-state schema declares — alternative order, criterion order,
grouping, selection, active encoding, sort, filter, and `transposed` (ADR-0008) — so a dimension
added later gets its revert for free. They are keyed by schema field, never by label. Figma's other
half is the anti-pattern: identity by name and hierarchy means a rename silently orphans the
override with no diagnostic [3], and the same mistake here would silently attach a revert to the
wrong dimension.

**3. Locked is a third view mode, beside personal and shared.** No-autosave protects a view from
*accidental* mutation. It does nothing about the colleague who deliberately saves over the view the
steering group is reading, because they did not know it was load-bearing. Locking is what says so
[1, 2].

- **personal** — lives in the owner's own store; nobody else's client ever holds it.
- **shared** — lives with the analysis; anyone the host permits to edit may save over it.
- **locked** — shared, and **no in-place write is offered to anybody** until it is explicitly
  unlocked. Unlocking is a deliberate, attributed act, recorded like any other change to the shared
  artifact (ADR-0011).

`comparanda` still invents no permission model (ADR-0012): the mode declares what kind of write is
*intended*, the host decides *who* may write, and the UI offers a control only where both permit
it. Provider capability remains the source of truth for what the store will accept
(`getCapabilities()`, ADR-0006 as amended); mode is a property of the saved-view record and
composes with it. Two sources of truth for editability is the bug, one composition of two facts is
not.

Locking never dead-ends a reader, because **`Save as new` is always available** — the same escape
ADR-0011's suggestion mode gives an editor without rights. In standalone mode there is one user and
the personal/shared split collapses, but the lock still carries: it travels in the mailed file and
tells the recipient which arrangement is the argument.

**4. A view sequence is an ordered list of saved views, and nothing more.** Add a `ViewSequence`: a
named, ordered list of references to saved views, each step carrying an optional caption, and each
step addressable in the URL exactly as a single view already is. Walking it loads each view in
turn. This is the cheapest high-value feature the prior-art survey found — a named, ordered,
re-enterable walk through the artifact [4] — because once saved views exist it is a list.

The scope is a hard boundary, not an opening position. **A step is a saved view.** No slide
layouts, no transitions, no drawing surface, no per-step arrangement that is not itself a saved
view, and no step state that the view-state schema cannot express. A sequence is a reading order
over the analysis; the moment it can hold anything else, arrangement starts carrying meaning the
data model cannot represent, and the artifact stops being the argument.

A step whose view has been deleted renders as a **visibly broken step** naming what is missing. It
never silently closes up, for the same reason a `Missing` measure is never a blank (ADR-0009).

**What this costs.** The comparison function grows a dimension map and an exclusion list, both
schema-driven. Locking adds one field, one state to the marker area, and an attributed unlock
event. Sequences add one small collection to the same `DataProvider<T>` shape everything else
already uses (ADR-0006 as amended), so they cost a store registration rather than an architecture.

### 2026-08-21 — View state has three classes of field, and only one is a dirty-state dimension

- **Status:** accepted
- **Date:** 2026-08-21
- **Deciders:** Thor Whalen

Clause 2 says the dimensions "are those the view-state schema declares", which reads every field of
view state as a dimension. ADR-0027 then persists the matrix's roving `tabindex` position in view
state, so that returning from the detail panel lands in the cell you left — and under clause 2 as
written, moving the keyboard cursor would raise the "Modified" marker and offer a "Revert cursor
position" control. That is precisely the false-positive marker this ADR exists to prevent, arriving
through a field clause 1's test does not catch: a cursor position is not a *derivation* of the
arrangement, it is not part of the arrangement at all.

**ADR-0027 gives way on nothing; this ADR was the one that assumed too much.** The view-state schema
declares each field into one of **three classes**, beside the field rather than in the comparison
function:

- **arrangement** — alternative order, criterion order, grouping, selection, active encoding, sort,
  filter, `transposed`. Saved with the view, compared, individually revertable. These are clause 2's
  dimensions, unchanged.
- **derivation** — `AxisOrder.provenance`. Saved and restored, never compared. Clause 1, unchanged.
- **session** — where the reader is rather than what they arranged: the roving `tabindex` position,
  scroll offset, whether the detail panel is open. **Never written into a saved view at all**, so it
  cannot be compared, cannot be reverted, and cannot mark a view modified. It is per-user,
  per-device and ephemeral, which is what ADR-0006's Context already says view state is.

A field with no declared class **fails schema validation** rather than defaulting into the dimension
set. Clause 2's "a dimension added later gets its revert for free" stands for arrangement fields and
is exactly what must not happen to the other two; defaulting is how this contradiction would arrive
a second time.

### 2026-10-27 — Saved views as built (#71)

- **Status:** accepted
- **Date:** 2026-10-27

The clauses above as code, and the choices they left open:

1. **The record.** A `SavedView` (`core/saved-views.ts`) holds an id, the analysis it arranges, a name, a mode, an owner and the arrangement. The arrangement is `snapshot`, the view state without `session`, so a cursor position cannot reach it. It also holds an attributed `events` log of `created`, `renamed`, `updated`, `locked` and `unlocked`. The log is how an unlock is "recorded like any other change": the record carries who unlocked it and when.
2. **Mode and host, composed in one place.** `viewAffordances(view, { actorId, authorize })` asks the mode first, then the host's `authorize` (ADR-0012). A locked view refuses update, rename and delete for everybody. Unlock is offered on a locked view only, and only to whoever the host authorises. A personal view refuses every write by anyone but its owner. `saveAsNew` is never refused, so a lock never dead-ends a reader. The store asks this before every write and rejects with the refusal's reason. The pure writes (`updateView`, `renameView`) refuse a locked view on their own as well.
3. **Where each mode lives.** `savedViewStore` (`store/saved-views.ts`) keeps personal views in the owner's provider, and shared and locked ones in a provider beside the analysis (ADR-0006, amendment 2026-10-27). A lock or unlock keeps the view where it is. A personal view is listed and handed to its owner only. Saving as new is always allowed as a personal view; saving a shared one asks the host (`createAffordance`). No view is born locked: a lock is an act of its own, recorded as one. Writes go one at a time, each built on the record as it stands. The store hands out copies read through the schema and the view-state migrations. A sequence may name only shared views, and its writes ask the host too (`edit-sequence`).
4. **A sequence step** is `{ viewId, caption? }` in a strict schema. "An ordered list of view ids, nothing more" is read with clause 4's optional caption, which is words about the step, not state. Any other field is refused. `stepsOf` gives a broken step that names the missing view, in its place.
5. **The fragment** is `#view=<id>`, or `#sequence=<id>&step=<n>` with `n` counted from 1, both URI-encoded (`viewFragment`, `parseViewFragment`). It is the same in the standalone file and on a host's link. Wiring it into the standalone page, and the "Modified" marker's UI, are view work outside this record.

### 2026-11-09 — The saved-views panel, and saved views in the standalone page (#117)

- **Status:** accepted
- **Date:** 2026-11-09

1. **The panel asks the store, and only the store.** `SavedViewStore.affordances(view, actorId)` and `.saveAffordance(current, { mode, ... })` answer before anything is offered, with the rule every write is refused by: the provider that keeps the view (`getCapabilities`), then the mode and the host (`viewAffordances`, `createAffordance`). The host is not asked about a write the provider would refuse. View code may not call the two core functions itself: they are on the boundary check's provider-blind list, beside `makeAffordances`.
2. **Showing a view is a move of the reader's.** `mountMatrix` takes a `savedViews` prop (`{ store, status? }`) and draws the panel with it, re-reading the list when the reader the identity names changes. What `status` has to say (nothing will outlive the tab, a write was refused) is the matrix's acknowledged `notice`, after the host's own, and a later write that succeeds clears a refusal. Showing a view lays its whole arrangement (`loadView`, the reader's position kept) over the host's view as one more part of the session overlay. Moves made before it give way to it; moves made after lie on top of it; a host that gives a view with a different arrangement replaces it. It is reported through `onViewChange`, so a persisted arrangement keeps it.
3. **The marker.** Once a view is shown or saved, the panel names it and says, by dimension, what the arrangement has moved on in (`viewMarker`). "Save over" and "Revert" sit beside the marker. Revert is the whole view; per-dimension revert, the fragment and sequences are not drawn yet.
4. **The standalone page keeps personal views in the browser** (`localSavedViews`, over `localCollectionProvider`): injected storage, the memory fallback with a notice, a loud refusal when the storage is full, one key per analysis. A stored view this version cannot read is not listed and is written back unchanged; stored text that is not a list at all is moved aside under `<key>.unreadable` before the first write. `@zodal/store-localstorage` was not used: it reads the global `localStorage` with no injection or fallback, and its query engine cost the page 3.5 kB it does not have. Shared views and sequences live beside the analysis and the file carries none (#291): their providers there are `emptyReadOnlyProvider()`, so the panel refuses them with that provider's reason. No flag says "standalone".

### 2026-11-09 — Shared views and sequences are written against a version (#290)

- **Status:** accepted
- **Date:** 2026-11-09

The 2026-10-27 record's clause 3 serialises writes within one store, so a lock and an update sent together through one client cannot lose the lock. Several clients writing one shared provider still raced: `DataProvider.update` is last-write-wins, which ADR-0011 clause 6 and ADR-0006 (2026-08-22, clause 3) rule out for shared data. Two clients, one locking and one updating the same shared view, could end with the view shared and updated and the lock gone, both writes reported as made.

1. **One versioned port, the analysis's.** The mechanism behind `versionedAnalysisSource` is now `versionedCollection` (`store/versioned-source.ts`), for any collection: per-record versions from one counter per collection, `getVersioned`, `updateIfVersion`, and `deleteIfVersion` (a removal is checked too, so a stale delete cannot remove a view someone locked). The analysis is a collection of one document, and its behaviour and tests are unchanged. A stale write rejects with the same `WriteConflict`, now generic over the record and naming it ("the view \"…\""), with nothing written; a write to a record someone removed says it was removed.
2. **Shared and locked views, and sequences, are read with their version and written only against it.** A lost race is a conflict, never an overwrite: a lock racing an update ends locked with the update told it lost, or updated with the lock told it lost. `savedViewStore` versions a plain provider it is given (`asVersioned`, once per provider object, so every store in the page over one provider checks the others). Versions kept this way are a compare-and-set **within one page or process**: they see only writes made through the wrapper. So a provider that other pages or processes write must honour the port itself, over its backend's own etag or revision, and declare it with `markVersioned`; one that reports `multiWriter` and does not is refused with that instruction, rather than given a check that would pass every write. A provider versioned already but without `deleteIfVersion` is refused rather than double-wrapped, and one provider has one wrapper (one clock): a second is refused. Known limit: `expectedVersion` is a number, which cannot carry an opaque ETag; a backend whose revision is a string needs the port widened. `versionedSavedViewStore` takes such providers and does no wrapping, so a page that never writes a shared view does not carry the versioning code.
3. **Personal views are written plainly.** They have one writer, their owner.
4. **The version is the provider's, never the record's.** As for the analysis (ADR-0011, 2026-10-20), versions are not part of any schema: a stored `SavedView` or `ViewSequence` has the shape it had, and no view-state migration is added.
5. **The panel says a lost race in words** (the conflict's message, beside the control) and reads the list again, so the reader sees what the other reader saved. Nothing is retried or merged by machine.
6. **The standalone page** takes no shared writes (`emptyReadOnlyProvider()`, which holds nothing and so honours the versioned port trivially, every checked write refused as its plain one is), and is built on `versionedSavedViewStore`.

### 2026-12-04 — Shared and locked views travel in the document (#384, decided as recommended by the owner)

- **Status:** accepted
1. **The document carries them.** Clause 3 of the original decision said a lock travels in the mailed file; with views in their own providers (2026-11-09) it did not. `Analysis.savedViews` (shared and locked views) and `Analysis.viewSequences` are two optional, additive fields in schema version 3 (not yet tagged, so no further step). Personal views never enter the document.
2. **The rule is small.** `saved-views-resolve`: a view in the document is shared or locked and arranges this analysis; a sequence is of this analysis. A step whose view is gone is not refused: it renders as a broken step (clause 4 of the sequences decision), and a view in a sequence may be locked, as the store allows.
3. **The shapes moved, the callers did not.** The view-state and saved-view shapes live in `core/schema/views.ts` (`core/view-state.ts` imports the migration harness, which imports the analysis schema, so they could not stay there); the old modules re-export them. The arrangement's objects are now strict, as every object in the artifact is, so a kept view refuses keys it does not name. The snapshot pins the view-state version: a later view-state version is also a new analysis schema version.
4. **The adapter is the seam that was there.** `documentSavedViews(source)` (`store/document-saved-views.ts`) is a shared-views collection and a sequences collection over the document, plugged into `savedViewStore` in place of the in-memory providers. Each is versioned (clause 6 of the 2026-11-09 amendment): the version is the document's, a stale write is a `WriteConflict`, and a conflict in which nobody touched these fields is retried on the fresh document, so a cell edit does not fail a lock (the retry is made on the document the conflict carries, against its version). The document and its version are read together, and over a source that does not version the collections are plain, written one at a time, and the store versions them itself. Two views written at once conflict only when they are the same view. Its capabilities are the source's: adding, changing and removing a view are one update of the document.
5. **The standalone page reads them, and cannot write.** `frozenDocumentSavedViews(analysis)` is the same two collections without the write path, in place of `emptyReadOnlyProvider()`. Measured on `relocation.json`, it costs 313 bytes of the page (218,558 -> 218,871 against the 219,136 limit), so ADR-0017's limit is not raised for it; the version of the adapter with the write path, over `inMemoryAnalysisSource`, would have cost 43 kB, and is why the read-only one is its own function. A locked view in the file is listed, shown as locked, and refused every write, with the reason the page gives for any read-only control.

## References
1. [Getting started with Airtable views — Airtable Support](https://support.airtable.com/docs/getting-started-with-airtable-views)
2. [Database views, filters, sorts & groups — Notion Help Center](https://www.notion.com/help/views-filters-and-sorts)
3. [Apply overrides to instances — Figma Help Center](https://help.figma.com/hc/en-us/articles/360039150733-Apply-overrides-to-instances)
4. [Presentation mode — Miro Help Center](https://help.miro.com/hc/en-us/articles/34307373858450-Presentation-mode) — **unverified:** the page refused automated retrieval and was not content-verified, so it is cited as the origin of the idea and never quoted. Clause 4 does not depend on it; the mechanism is a list of our own saved views.
