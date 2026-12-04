/**
 * The name a local identity writes under, asked for once (#193, ADR-0012
 * default 2), wherever the matrix can write as that identity: the detail
 * panel's discussion and the suggestions panel (#274). One component, so the
 * field reads, refuses and is described the same way in both.
 */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

import { refusedField, useSend } from './send.js';

/**
 * Give the writer a name before their first write. Offered, as a `name` on a
 * panel's writes, only while the identity is one that takes a typed name
 * (`localIdentity()`) and has none; absent, the panel asks for no name.
 */
export type TakeName = (typed: string) => Promise<void>;

/**
 * The name being typed, held by the matrix rather than by its field (#328), so a field drawn again (the panel closed
 * and reopened, the other panel's field) starts from it, and a panel reads from it whether a draft is held (#321).
 * `undefined` holds nothing; `''` is a field emptied but not yet left, still held, so the panel is not pulled out from
 * under the reader. Typing redraws nothing; only letting a hold go does, so a panel kept for it alone can close.
 */
export interface NameDraft {
  get(): string | undefined;
  set(typed: string | undefined): void;
  /** Told each name typed, so every field shows the draft as it is typed and not only once focused (#353). Returns its unsubscribe. */
  subscribe(listener: (typed: string | undefined) => void): () => void;
}

/** What a panel that signs its writes is given to ask for a name. */
export interface NameWrites {
  /** Give the writer a name before their first write (#193, #274); see `TakeName` for when it is present. */
  name?: TakeName;
  /** The draft of that name: `Matrix` supplies its own wherever `name` is given without one. */
  nameDraft?: NameDraft;
}

/**
 * The matrix's one name draft (#328), shared by every panel's field. Forgotten whenever no name is asked for (taken,
 * or the identity changed), so a draft never passes to another identity. Letting a hold go redraws the matrix.
 */
export function useNameDraft(asked: unknown): NameDraft {
  const [, redraw] = useState({});
  const typed = useRef<string>();
  const listeners = useRef(new Set<(typed: string | undefined) => void>());
  // One object for the matrix's life, so a field subscribes once; a draft is only ever read through it.
  const draft = useRef<NameDraft>();
  draft.current ??= {
    get: () => typed.current,
    // Typing redraws only the fields that listen; only letting a hold go (`undefined`) redraws the matrix, so a panel kept for it alone can close.
    set: (t) => { typed.current = t; if (t === undefined) redraw({}); else listeners.current.forEach((l) => l(t)); },
    subscribe: (listener) => { listeners.current.add(listener); return () => listeners.current.delete(listener); },
  };
  if (!asked) typed.current = undefined;
  return draft.current;
}

/**
 * It says where the name is kept and that others see it as unverified,
 * because both are true and neither is obvious.
 */
export function NameForm({ name, idBase, draft }: { name: TakeName; idBase: string; draft?: NameDraft | undefined }) {
  // Once the name is taken the form leaves the tree, and the matrix puts focus on its region's heading (#275).
  const { draft: text, setDraft: setText, error, busy, submit, clearError } = useSend(name, 'type a name first.', draft?.get());
  // Left empty, by focus or by leaving the tree, the hold goes; never on emptying the box, which would drop focus out from under the reader.
  const release = () => { if (draft?.get() === '') draft.set(undefined); };
  // Where focus is, or is going, is a name form (this one or the other panel's): the hold is not let go from under it.
  const inNameForm = (n: unknown) => (n as Element | null)?.closest?.('[data-detail="name"]');
  useLayoutEffect(() => () => { if (!inNameForm(document.activeElement)) release(); }, []);
  // Another field's typing shows here at once (#353), without the matrix being drawn again, and it makes a refusal said here stale (#371).
  useLayoutEffect(() => draft?.subscribe((t) => { if (t !== undefined) { setText(t); clearError(); } }), [draft]);
  // Focus moving within a name form (the box to its own button, or to the other panel's box) keeps the hold; leaving lets it go (#352).
  // Not while the window itself lost focus: the reader is away, not done.
  const leaving = (e: FocusEvent) => { if (!inNameForm(e.relatedTarget) && document.hasFocus()) release(); };
  return (
    <form class="comparanda-compose" onSubmit={submit} onFocusOut={leaving} data-detail="name">
      <label for={`${idBase}-name`}>Your name</label>
      <input
        id={`${idBase}-name`} type="text" autocomplete="name" {...refusedField(error, `${idBase}-name-error`, `${idBase}-name-hint`)} value={text}
        onInput={(e) => { const v = (e.currentTarget as HTMLInputElement).value; setText(v); draft?.set(v); }}
      />
      <p id={`${idBase}-name-hint`} class="comparanda-panel-hint">
        Saved on this device, not in an account. It is shown beside what you write, marked unverified: nobody checks it.
      </p>
      {/* WebKit moves focus from the box to the page on a button press (buttons are not mouse-focusable there), and the blur would let the hold go before the click lands (#363): a press does not take focus, so the box keeps it and the click submits. */}
      <button type="submit" aria-disabled={busy} onMouseDown={(e) => e.preventDefault()}>Use this name</button>
      {error && <p role="alert" id={`${idBase}-name-error`} key={error.attempt}>{`Name not kept: ${error.text}`}</p>}
    </form>
  );
}
