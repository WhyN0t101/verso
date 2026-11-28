import './style.css';
import {fontsReady} from './fonts';
import {clothReady} from './textures/draw';
import {state, persist, findBook} from './state';
import {makeBook, updateBook} from './data/books';
import {countLabel, matchLabel, stepMatch} from './search';
import type {Status} from './types';
import {$, downloadBlob, runUndoToast, toast, toastAction} from './util';
import {createShelf, type Shelf} from './scene/shelf';
import {initPanel, showPanel, hidePanel, fillPanel} from './ui/panel';
import {initForm, openForm, closeForm, setGenreOptions} from './ui/form';
import {initExport, openExport, closeExport} from './ui/exportDialog';
import {renderList} from './ui/list';
import {closeSectionSheet, currentView, initSections, renderSections} from './ui/sections';
import {enterSelect, exitSelect, initSelect, togglePick} from './ui/selectMode';
import {matchingIds, removeBooks, restoreBooks} from './data/bulk';
import {createToneQueue} from './toneQueue';
import {dominantTone, loadCover} from './covers';
import {initStyle, openStyle, closeStyle, applyBackground, applyStudy} from './ui/style';
import {STORAGE_KEY} from './data/storage';
import {applyImport, buildBackup, parseBackup} from './data/backup';
import {createReminder} from './data/backupReminder';
import {readLastCase, saveLastCase} from './data/viewMemory';
import {announce} from './ui/announce';
import {isUndoShortcut, keyTargetOf, shelfKeyAction, undoButton} from './keymap';

// First paint must not wait for fonts or the cloth photo, so the page says what it is doing while they load. A static #loading in index.html wins over this one.
const loadingNote = document.getElementById('loading') ?? document.body.appendChild(Object.assign(document.createElement('div'), {id: 'loading', textContent: 'Loading your shelf…'}));
loadingNote.setAttribute('role', 'status');

// Books drawn before the cloth photo arrives stay plain, so it gets a moment, but never holds the page up.
await Promise.all([fontsReady, Promise.race([clothReady, new Promise((r) => setTimeout(r, 1500))])]);

// Dev only: `?books=150` swaps in generated books (memory only until something persists).
if (import.meta.env.DEV) {
  const n = Number(new URLSearchParams(location.search).get('books'));
  if (n > 0) {
    const {generateBooks} = await import('./dev/seedBooks');
    state.books = generateBooks(Math.min(n, 1000), new URLSearchParams(location.search).has('covers'));
    state.seeded = false;
  }
}

const hint = $('hint');
const tip = $('tip');
let shelf: Shelf | null = null;
let listMode = false;

/** Opens a book. Shelf arrow-key moves pass focus = false so the arrow keys keep working on the canvas. */
function select(id: string, focus = true): void {
  const b = findBook(id);
  if (!b) return;
  state.sel = id;
  shelf?.wake();
  updateCount();
  showPanel(b, focus);
  hint.style.opacity = '0';
  tip.style.opacity = '0';
  document.body.classList.add('book-open');
}

/** A click or tap on a book: opens it, or in Select mode ticks it. */
function activate(id: string, focus = true): void {
  if (state.selecting) togglePick(id);
  else select(id, focus);
}

function deselect(): void {
  state.sel = null;
  shelf?.wake();
  updateCount();
  hidePanel();
  hint.style.opacity = '1';
  document.body.classList.remove('book-open');
}

/** The header count: all books, or how many match while a search, status or section filter is on. Also the match position text. */
function updateCount(): void {
  const filtering = !!(state.q || state.status || state.section);
  const ids = filtering ? matchingIds(state.books, state.q, state.status, state.section?.genres ?? null) : [];
  $('count').textContent = countLabel(filtering ? ids.length : state.books.length, state.books.length, filtering);
  // Optional elements the page may provide: #searchCount shows 'No matches', '10 matches' or '3 of 10'; the buttons step through matches.
  const out = document.getElementById('searchCount');
  if (out) out.textContent = matchLabel(ids.length, state.sel ? ids.indexOf(state.sel) : -1, filtering);
  for (const id of ['searchPrev', 'searchNext']) {
    const btn = document.getElementById(id);
    if (btn instanceof HTMLButtonElement) btn.disabled = ids.length === 0;
  }
}

/** Everything that depends on the book list: shelf geometry, count, empty state, list rows, genre suggestions. */
function refresh(): void {
  const n = state.books.length;
  updateCount();
  $('empty').classList.toggle('hidden', n > 0 || listMode);
  setGenreOptions([...new Set(state.books.map((b) => b.genre))].sort());
  shelf?.rebuild();
  renderStatusChips();
  if (listMode) renderList(activate);
}

function setListMode(on: boolean): void {
  listMode = on;
  if (state.sel) deselect();
  $('listView').classList.toggle('hidden', !on);
  $('hint').classList.toggle('hidden', on);
  document.body.classList.toggle('list-mode', on);
  $('viewToggle').textContent = on ? 'Shelf view' : 'List view';
  shelf?.setVisible(!on);
  refresh();
}

/** Removes books and offers Undo for a few seconds. Single deletes and Select-mode deletes share it, so both can be taken back. */
function deleteWithUndo(ids: ReadonlySet<string>): void {
  const {books, removed} = removeBooks(state.books, ids);
  if (!removed.length) return;
  state.books = books;
  persist();
  refresh();
  const {label, keys} = undoButton(navigator.platform, matchMedia('(pointer: coarse)').matches);
  toastAction(`Deleted ${removed.length} ${removed.length === 1 ? 'book' : 'books'}.`, label, () => {
    state.books = restoreBooks(state.books, removed);
    persist();
    refresh();
  }, 8000, {undo: true, keys});
}

/** Where the person left off; the first view event is the wall being built, not a move, so it is not stored. */
const savedCase = readLastCase(localStorageOrNull());
let viewRestored = false;

/** localStorage throws in some private modes; every user of it here copes with a missing store. */
function localStorageOrNull(): Pick<Storage, 'getItem' | 'setItem'> {
  try {
    return localStorage;
  } catch {
    return {getItem: () => null, setItem: () => undefined};
  }
}

shelf = createShelf($<HTMLCanvasElement>('gl'), {
  onPick(id) {
    if (id) {
      // A pointer tap on the canvas: focus stays on the canvas, where the arrow keys work.
      if (id !== state.sel || state.selecting) activate(id, false);
    } else if (state.sel) deselect();
  },
  onLongPress: (id) => enterSelect(id),
  onView(view) {
    renderSections(view);
    if (viewRestored) saveLastCase(localStorageOrNull(), view.caseIndex);
  },
  onHover(title, x, y) {
    if (title === null) {
      tip.style.opacity = '0';
      return;
    }
    tip.textContent = title;
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
    tip.style.opacity = '1';
  },
});

if (shelf) {
  shelf.restoreCase(savedCase);
  viewRestored = true;
  // A focusable canvas is what lets the keyboard reach the shelf; the global :focus-visible rule draws its ring.
  const canvas = $<HTMLCanvasElement>('gl');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'group');
  canvas.setAttribute('aria-label', 'Bookshelf. Arrow keys move between books, Page Up and Page Down between bookcases, Home goes to the first bookcase, Escape closes the open book.');
}
loadingNote.remove();

initPanel({
  onClose: deselect,
  onEdit: (b) => openForm(b),
  onExport: (b) => openExport(b),
  onChange() {
    persist();
    // A status edit changes the chip counts and can move the book in or out of the active filter.
    renderStatusChips();
    if (listMode && state.status) renderList(activate);
  },
  onDelete(b) {
    deselect();
    deleteWithUndo(new Set([b.id]));
  },
});

initSelect({
  onChange() {
    // Picks come from taps, long presses and the bar's buttons: whichever it was, the shelf must redraw the glow.
    shelf?.wake();
    if (state.selecting && state.sel) deselect();
    if (listMode) renderList(activate);
  },
  onDelete: (ids) => deleteWithUndo(new Set(ids)),
});

initForm((draft, editingId) => {
  if (editingId) {
    const b = findBook(editingId);
    if (b) {
      updateBook(b, draft);
      persist();
      refresh();
      if (state.sel === b.id) fillPanel(b);
    }
    return;
  }
  const b = makeBook(draft);
  state.books.push(b);
  persist();
  if (state.sel) deselect();
  $<HTMLInputElement>('q').value = '';
  state.q = '';
  refresh();
  shelf?.focusBook(b.id);
  setTimeout(() => select(b.id), 350);
});

// Books that have a cover but no stored tone (imports, old backups) get one in the background.
let toneSave = 0;
const tones = createToneQueue({
  load: (url) => loadCover(url, {background: true}),
  analyse: dominantTone,
  concurrency: 1,
  onTone(b) {
    if (!state.books.includes(b)) return;
    shelf?.retone(b);
    clearTimeout(toneSave);
    toneSave = window.setTimeout(persist, 1500);
  },
});
initExport();
initSections(
  (i) => shelf?.focusCase(i),
  () => {
    if (state.sel) deselect();
    updateCount();
    if (listMode) renderList(activate);
    const view = currentView();
    if (view) renderSections(view);
  },
);
initStyle(() => shelf?.applySettings());

const menu = $('menu');
const setMenu = (open: boolean): void => {
  menu.classList.toggle('hidden', !open);
  $('menuBtn').setAttribute('aria-expanded', String(open));
};
$('menuBtn').addEventListener('click', (ev) => {
  ev.stopPropagation();
  setMenu(menu.classList.contains('hidden'));
});
menu.addEventListener('click', () => setMenu(false));
document.addEventListener('click', () => setMenu(false));
$('openStyle').addEventListener('click', openStyle);
$('styleBtn').addEventListener('click', openStyle);
$('emptyAdd').addEventListener('click', () => $('add').click());
$('resetLook').addEventListener('click', () => {
  applyStudy(state.settings);
  persist();
  applyBackground(state.settings.background);
  shelf?.applySettings();
  toast('Appearance reset to Study.');
});
const showGroup = (): void => {
  $('groupToggle').textContent = `Group by genre: ${state.settings.groupByGenre ? 'on' : 'off'}`;
};
showGroup();
$('groupToggle').addEventListener('click', () => {
  if (state.sel) deselect();
  state.section = null;
  if (state.settings.groupByGenre) delete state.settings.groupByGenre;
  else state.settings.groupByGenre = true;
  persist();
  showGroup();
  refresh();
  shelf?.focusCase(0);
});

const reminder = createReminder(localStorageOrNull());
function exportBackup(): void {
  const name = `verso-backup-${new Date().toISOString().slice(0, 10)}.json`;
  downloadBlob(new Blob([buildBackup(state.books, state.settings)], {type: 'application/json'}), name);
  reminder.markBackedUp();
  toast(`Backed up ${state.books.length} books.`);
}
$('exportBackup').addEventListener('click', exportBackup);
$('importBackup').addEventListener('click', () => $('importFile').click());
const importFile = $<HTMLInputElement>('importFile');
importFile.addEventListener('change', async () => {
  const file = importFile.files?.[0];
  importFile.value = '';
  if (!file) return;
  try {
    const parsed = parseBackup(await file.text());
    const ok = confirm(`Import ${parsed.books.length} books? Books with the same id on this shelf will be overwritten.`);
    if (!ok) return;
    if (state.sel) deselect();
    const merged = applyImport(state.books, state.seeded, parsed.books);
    state.books = merged.books;
    if (parsed.settings) state.settings = parsed.settings;
    persist();
    applyBackground(state.settings.background);
    showGroup();
    shelf?.applySettings();
    refresh();
    tones.add(state.books);
    const skipped = parsed.skipped ? `, skipped ${parsed.skipped} unreadable` : '';
    toast(`Imported: ${merged.added} new, ${merged.updated} updated${skipped}.`);
  } catch (err) {
    toast(err instanceof Error ? err.message : 'Could not import that file.');
  }
});

$('add').addEventListener('click', () => {
  if (state.selecting) exitSelect();
  openForm(null);
});
$('viewToggle').addEventListener('click', () => setListMode(!listMode));

/** The search text or status filter changed: close the open book, repaint the list and pan to the first match. */
function filterChanged(): void {
  if (state.sel) deselect();
  updateCount();
  announceMatches();
  if (listMode) renderList(activate);
  shelf?.revealMatch();
}

let announceTimer = 0;
/** Says how many books match, once typing pauses, so a screen reader is not read every keystroke. */
function announceMatches(): void {
  clearTimeout(announceTimer);
  if (!(state.q || state.status || state.section)) return;
  announceTimer = window.setTimeout(() => {
    const n = matchingIds(state.books, state.q, state.status, state.section?.genres ?? null).length;
    announce(n === 0 ? 'No matching books.' : `${n} matching ${n === 1 ? 'book' : 'books'}.`);
  }, 600);
}

const search = $<HTMLInputElement>('q');
search.addEventListener('input', () => {
  state.q = search.value.trim().toLowerCase();
  filterChanged();
});
function renderStatusChips(): void {
  const box = $('statusChips');
  box.replaceChildren();
  const count = (st: Status): number => state.books.filter((b) => b.status === st).length;
  const entries: [Status | '', string, number][] = [['', 'All', state.books.length], ['wishlist', 'Wishlist', count('wishlist')], ['reading', 'Reading', count('reading')], ['finished', 'Finished', count('finished')]];
  for (const [value, label, n] of entries) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'statuschip';
    btn.setAttribute('aria-pressed', String(state.status === value));
    if (value) {
      const shape = document.createElement('span');
      shape.className = `shape ${value}`;
      shape.setAttribute('aria-hidden', 'true');
      btn.appendChild(shape);
    }
    const text = document.createElement('span');
    text.textContent = label;
    const num = document.createElement('span');
    num.className = 'n';
    num.textContent = String(n);
    btn.append(text, num);
    btn.addEventListener('click', () => {
      state.status = value;
      renderStatusChips();
      filterChanged();
    });
    box.appendChild(btn);
  }
}

/**
 * Opens the next (dir 1) or previous (-1) match and pans to it; wraps at the ends. Focus is not moved, so the field
 * or button that asked keeps it and the next press works. Enter and Shift+Enter in the search field call it, and so do
 * the optional #searchNext and #searchPrev buttons.
 */
function goToMatch(dir: 1 | -1): void {
  if (!(state.q || state.status || state.section)) return;
  const ids = matchingIds(state.books, state.q, state.status, state.section?.genres ?? null);
  const id = stepMatch(ids, state.sel, dir);
  const book = findBook(id);
  if (!id || !book) return;
  shelf?.focusBook(id);
  activate(id, false);
  announce(`Match ${ids.indexOf(id) + 1} of ${ids.length}: ${book.title}`);
}
$('q').addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter') return;
  goToMatch(ev.shiftKey ? -1 : 1);
});
document.getElementById('searchPrev')?.addEventListener('click', () => goToMatch(-1));
document.getElementById('searchNext')?.addEventListener('click', () => goToMatch(1));

addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  if (state.selecting) exitSelect();
  else if (closeSectionSheet()) return;
  else if (!menu.classList.contains('hidden')) setMenu(false);
  else if (!$('style').classList.contains('hidden')) closeStyle();
  else if (!$('modal').classList.contains('hidden')) closeForm();
  else if (!$('export').classList.contains('hidden')) closeExport();
  else if (state.sel) deselect();
  else if (state.section) {
    state.section = null;
    updateCount();
    if (listMode) renderList(activate);
    const view = currentView();
    if (view) renderSections(view);
  } else if (state.q) {
    $<HTMLInputElement>('q').value = '';
    state.q = '';
    updateCount();
    if (listMode) renderList(activate);
  }
});

const overlayOpen = (): boolean => ['modal', 'export', 'style'].some((id) => !$(id).classList.contains('hidden'));

// Keyboard on the shelf; shelfKeyAction (keymap.ts) decides which key presses belong to it.
addEventListener('keydown', (ev) => {
  if (!shelf || ev.defaultPrevented) return;
  const nav = shelfKeyAction(ev, keyTargetOf(ev.target), {listMode, selecting: state.selecting, overlayOpen: overlayOpen()});
  if (!nav) return;
  ev.preventDefault();
  if (nav === 'home') {
    // Reset the view: close the open book and go back to the first bookcase.
    if (state.sel) deselect();
    shelf.focusCase(0);
    announce('Back to the first bookcase.');
    return;
  }
  const id = shelf.neighbour(state.sel, nav);
  if (!id) {
    announce('No more books that way.');
    return;
  }
  shelf.focusBook(id);
  select(id, false);
  announce(shelf.place(id));
});

// Ctrl/Cmd+Z takes back the last delete while its Undo toast is showing; in a text field the field's own undo wins.
addEventListener('keydown', (ev) => {
  if (ev.defaultPrevented || !isUndoShortcut(ev, keyTargetOf(ev.target))) return;
  if (runUndoToast()) ev.preventDefault();
});

// Every save writes the whole shelf, so a tab that kept editing would erase what another tab saved.
addEventListener('storage', (ev) => {
  if (ev.key === STORAGE_KEY) toastAction('The shelf was changed in another tab.', 'Reload', () => location.reload(), 60_000);
});

// The hint teaches the gesture once; any first interaction retires it for good.
const HINT_KEY = 'verso.hintSeen';
const hintSeen = (): boolean => {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
};
if (hintSeen()) hint.classList.add('gone');
else {
  const dismiss = (): void => {
    hint.classList.add('gone');
    try {
      localStorage.setItem(HINT_KEY, '1');
    } catch {
      // Private mode: the hint just comes back next visit.
    }
    for (const ev of ['pointerdown', 'keydown', 'wheel']) removeEventListener(ev, dismiss, true);
  };
  for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, dismiss, {capture: true, passive: true});
}

// After the first frames are on screen, so the queue never competes with startup.
const startTones = (): void => {
  tones.add(state.books);
  // Later than the first paint and the tones; the demo shelf is not worth a backup.
  setTimeout(() => {
    if (state.seeded || !reminder.due(state.books.length)) return;
    reminder.markReminded();
    toastAction('Your shelf lives only in this browser, and it has been a while since a backup.', 'Back up now', exportBackup, 15_000);
  }, 5000);
};
if ('requestIdleCallback' in window) requestIdleCallback(startTones, {timeout: 3000});
else setTimeout(startTones, 1500);

// Without WebGL the flat list is the whole app.
setListMode(!shelf);
if (!shelf) $('viewToggle').classList.add('hidden');
