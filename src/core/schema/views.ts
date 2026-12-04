/**
 * The shapes of an arrangement and of what is saved of it: the view state, a saved view, a sequence of them.
 *
 * Here, under `schema/`, and not beside the code that works on them, because the analysis document carries
 * saved views (#384) and so imports these: `core/view-state.ts` imports the migration harness, which imports
 * `schema/analysis.ts`, so the shapes cannot live there without a cycle. Both modules re-export them, so no
 * caller moves. Nothing here imports the analysis or the migrations.
 */
import * as z from 'zod/mini';

/** The view-state schema version. Independent of the analysis `SCHEMA_VERSION`. */
export const VIEW_STATE_VERSION = 1;

/** Which axis a view-state operation applies to. The same spelling `Group.axis` uses. */
const AxisName = z.enum(['alternatives', 'criteria']);

/**
 * How an order was arrived at (ADR-0025, ADR-0007 amendment clause 1).
 *
 * - `authored` -- the order the analysis document lists them in.
 * - `manual`   -- a person moved things; `by` names them.
 * - `sorted`   -- a single-criterion sort, which ADR-0008 treats as seriation
 *                 on a one-criterion input; `by` names who asked, if known.
 * - `seriated` -- computed. Carries the method and every parameter needed to
 *                 answer "why is it in this order" and to re-derive it.
 */
export const OrderProvenance = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('authored') }),
  z.strictObject({
    kind: z.literal('manual'),
    /** The user who arranged it. Required: an unattributed hand arrangement cannot be explained. */
    by: z.string(),
    at: z.optional(z.string()),
  }),
  z.strictObject({
    kind: z.literal('sorted'),
    criterionId: z.string(),
    measure: z.string(),
    direction: z.enum(['best-first', 'worst-first']),
    by: z.optional(z.string()),
    at: z.optional(z.string()),
  }),
  z.strictObject({
    kind: z.literal('seriated'),
    method: z.string(),
    /** Required: ADR-0025 says the record carries it, enough to re-derive the order. */
    linkage: z.string(),
    measure: z.string(),
    distance: z.string(),
    /** ADR-0025's two policies, and only those. */
    missingPolicy: z.enum(['structural-matches', 'skip-all']),
    minOverlap: z.number(),
    /** Achieved Hamiltonian path length. */
    pathLength: z.number(),
    /** Ids left out for too little overlap -- visibly parked, never dropped (ADR-0025). */
    parked: z._default(z.array(z.string()), []),
    /** Any further method parameters, so a run can be reproduced exactly. */
    params: z._default(z.record(z.string(), z.unknown()), {}),
    at: z.optional(z.string()),
  }),
]);
export type OrderProvenance = z.infer<typeof OrderProvenance>;

/**
 * Pins and locked runs: **inputs** to seriation, never overrides applied to its
 * output (ADR-0025). They sit beside `order`, not inside `provenance`, because
 * they survive re-runs and outlive any one method.
 */
export const OrderConstraints = z.strictObject({
  /** An id held at a position. */
  pins: z._default(z.array(z.strictObject({ id: z.string(), position: z.number() })), []),
  /** Runs of ids kept contiguous and in this order. */
  lockedRuns: z._default(z.array(z.array(z.string())), []),
});
export type OrderConstraints = z.infer<typeof OrderConstraints>;

/** An explained order: the arrangement, how it came about, and what constrains it. */
export const AxisOrder = z.strictObject({
  order: z.array(z.string()),
  provenance: OrderProvenance,
  constraints: z._default(OrderConstraints, { pins: [], lockedRuns: [] }),
});
export type AxisOrder = z.infer<typeof AxisOrder>;

/** The reader's selection. Here, and never in the analysis document (ADR-0008). */
export const Selection = z.strictObject({
  alternatives: z._default(z.array(z.string()), []),
  criteria: z._default(z.array(z.string()), []),
  cells: z._default(z.array(z.strictObject({ alternativeId: z.string(), criterionId: z.string() })), []),
});
export type Selection = z.infer<typeof Selection>;

/**
 * Which of the document's groups each axis is currently grouped by. The groups
 * themselves are data in the analysis; *choosing to group by them* is view
 * state. Empty means ungrouped.
 */
export const Grouping = z.strictObject({
  alternatives: z._default(z.array(z.string()), []),
  criteria: z._default(z.array(z.string()), []),
});
export type Grouping = z.infer<typeof Grouping>;

/** A plain sort request. The order it produced is recorded in `AxisOrder`. */
export const Sort = z.strictObject({
  axis: AxisName,
  criterionId: z.string(),
  measure: z.string(),
  direction: z.enum(['best-first', 'worst-first']),
});
export type Sort = z.infer<typeof Sort>;

/** What is hidden from this view. Hiding is view state; deleting is not. */
export const Filter = z.strictObject({
  hiddenAlternatives: z._default(z.array(z.string()), []),
  hiddenCriteria: z._default(z.array(z.string()), []),
});
export type Filter = z.infer<typeof Filter>;

/**
 * Where the reader is. The roving `tabindex` position (ADR-0027) is kept by id,
 * never by index, so a reorder does not move the cursor to a different cell:
 * both ids name a cell, one names a header, none is the corner.
 */
export const Session = z.strictObject({
  focus: z.optional(z.strictObject({
    alternativeId: z.optional(z.string()),
    criterionId: z.optional(z.string()),
  })),
  detailPanelOpen: z.optional(z.boolean()),
});
export type Session = z.infer<typeof Session>;

export const ViewState = z.strictObject({
  schemaVersion: z.literal(VIEW_STATE_VERSION),
  alternativeOrder: AxisOrder,
  criterionOrder: AxisOrder,
  grouping: z._default(Grouping, { alternatives: [], criteria: [] }),
  selection: z._default(Selection, { alternatives: [], criteria: [], cells: [] }),
  /** The active encoding's registered id. v1 ships `text-only` (ADR-0032). */
  encoding: z._default(z.string(), 'text-only'),
  sort: z.optional(Sort),
  filter: z._default(Filter, { hiddenAlternatives: [], hiddenCriteria: [] }),
  /** Alternatives as rows is the convention, not a law (ADR-0008). */
  transposed: z._default(z.boolean(), false),
  session: z._default(Session, {}),
});
export type ViewState = z.infer<typeof ViewState>;

export const SAVED_VIEW_MODES = ['personal', 'shared', 'locked'] as const;
export type SavedViewMode = (typeof SAVED_VIEW_MODES)[number];

/** Every change to a saved view, attributed: what an unlock is recorded as, like any other change (ADR-0011). */
export const SavedViewEvent = z.strictObject({
  act: z.enum(['created', 'renamed', 'updated', 'locked', 'unlocked']),
  by: z.string(),
  at: z.string(),
});
export type SavedViewEvent = z.infer<typeof SavedViewEvent>;

/** A saved view: a name, a mode, an owner, the arrangement without the session, and its history. */
export const SavedView = z.strictObject({
  id: z.string(),
  /** The analysis it arranges. */
  analysisId: z.string(),
  name: z.string().check(z.trim(), z.minLength(1)),
  mode: z.enum(SAVED_VIEW_MODES),
  /** Who saved it first: a personal view's only reader. */
  ownerId: z.string(),
  /** The arrangement: no session, so a cursor position can never mark it modified (ADR-0007, 2026-08-21). */
  snapshot: z.omit(ViewState, { session: true }),
  events: z.array(SavedViewEvent),
});
export type SavedView = z.infer<typeof SavedView>;

/** A step of a sequence: a saved view's id, and an optional caption. Nothing more (ADR-0007 clause 4). */
export const ViewStep = z.strictObject({ viewId: z.string(), caption: z.optional(z.string()) });
export type ViewStep = z.infer<typeof ViewStep>;

/** A named, ordered walk through saved views. */
export const ViewSequence = z.strictObject({
  id: z.string(),
  analysisId: z.string(),
  name: z.string().check(z.trim(), z.minLength(1)),
  steps: z.array(ViewStep),
});
export type ViewSequence = z.infer<typeof ViewSequence>;
