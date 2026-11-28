import type {NavKey} from './scene/nav';

/** What a key press landed on, reduced to what the decision needs. */
export interface KeyTarget {
  /** A field the person types in: input, textarea, select or contenteditable. Keys belong to it. */
  editable: boolean;
  /** A button or link outside a field. Its own keys (Enter, Space) matter; arrows do not. */
  control: boolean;
  /** Inside the book panel (its Close button included). */
  inPanel: boolean;
}

export interface KeyPress {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

export interface KeyContext {
  listMode: boolean;
  selecting: boolean;
  overlayOpen: boolean;
}

const NAV_KEYS: Record<string, NavKey> = {ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', PageDown: 'caseNext', PageUp: 'casePrev'};

/**
 * What a key press does on the shelf: a move, `'home'` (reset the view), or null to leave the key alone. Fields keep their
 * keys; buttons keep theirs too, except inside the book panel, where focus sits after a list open and the arrows must still
 * move between books. Nothing happens in list view, Select mode or with a dialog open.
 */
export function shelfKeyAction(press: KeyPress, target: KeyTarget | null, ctx: KeyContext): NavKey | 'home' | null {
  const nav = NAV_KEYS[press.key];
  if (!nav && press.key !== 'Home') return null;
  if (press.altKey || press.ctrlKey || press.metaKey) return null;
  if (ctx.listMode || ctx.selecting || ctx.overlayOpen) return null;
  if (target?.editable) return null;
  if (target?.control && !target.inPanel) return null;
  return nav ?? 'home';
}

const FIELD = 'input, textarea, select, [contenteditable]';

/** Reduces a DOM event target to a KeyTarget. Anything that is not an element (the window, the document) counts as the page. */
export function keyTargetOf(t: EventTarget | null): KeyTarget | null {
  if (!(t instanceof Element)) return null;
  return {editable: t.closest(FIELD) !== null, control: t.closest('button, a') !== null, inPanel: t.closest('#panel') !== null};
}

/** Ctrl+Z (Cmd+Z on a Mac) with nothing typed into a field: the keyboard route to the Undo in a toast. Not Shift+Z (redo), and fields keep their own undo. */
export function isUndoShortcut(press: KeyPress & {shiftKey: boolean}, target: KeyTarget | null): boolean {
  if (press.key.toLowerCase() !== 'z' || press.shiftKey || press.altKey) return false;
  if (press.ctrlKey === press.metaKey) return false;
  return !target?.editable;
}
/** The Undo button's label and aria-keyshortcuts: the shortcut is shown only on a fine pointer (a touch device has no Ctrl key to press). */
export function undoButton(platform: string, coarsePointer: boolean): {label: string; keys: string} {
  const mac = /mac|iphone|ipad|ipod/i.test(platform);
  const keys = mac ? 'Meta+Z' : 'Control+Z';
  return {label: coarsePointer ? 'Undo' : mac ? 'Undo (⌘Z)' : 'Undo (Ctrl+Z)', keys};
}