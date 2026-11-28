import type {Book} from '../types';
import {$} from '../util';
import {STATUS_LABELS, applyStatus, isoDate, todayIso} from '../data/books';
import type {Status} from '../types';
import {spineLook} from '../textures/draw';

export interface PanelHooks {
  onClose(): void;
  onEdit(b: Book): void;
  onDelete(b: Book): void;
  onExport(b: Book): void;
  /** Notes or rating changed on the open book. */
  onChange(): void;
}

const panel = $('panel');
let hooks: PanelHooks;
let current: Book | null = null;
let delArm = false;
let delTimer = 0;
let saveTimer = 0;
let notesPending = false;
/** What had focus when the panel opened, to give it back on close. */
let opener: HTMLElement | null = null;

function renderStars(b: Book): void {
  const box = $('pStars');
  box.replaceChildren();
  for (let i = 1; i <= 5; i++) {
    const s = document.createElement('button');
    s.type = 'button';
    s.textContent = '★';
    s.setAttribute('aria-label', `${i} ${i === 1 ? 'star' : 'stars'}`);
    s.setAttribute('aria-pressed', String(b.rating === i));
    if (i <= b.rating) s.className = 'on';
    s.addEventListener('click', () => {
      b.rating = b.rating === i ? 0 : i;
      hooks.onChange();
      renderStars(b);
    });
    box.appendChild(s);
  }
}

/** Chips double as the badge: the active one is lit, a second click clears it. */
function renderStatus(b: Book): void {
  const box = $('pStatus');
  box.replaceChildren();
  // Keys of a Record<Status, string>, so they are Statuses; Object.keys only widens them to string.
  for (const id of Object.keys(STATUS_LABELS) as Status[]) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip' + (b.status === id ? ' on ' + id : '');
    const shape = document.createElement('span');
    shape.className = `shape ${id}`;
    shape.setAttribute('aria-hidden', 'true');
    chip.append(shape, document.createTextNode(STATUS_LABELS[id]));
    chip.setAttribute('aria-pressed', String(b.status === id));
    chip.addEventListener('click', () => {
      applyStatus(b, b.status === id ? undefined : id);
      hooks.onChange();
      renderStatus(b);
    });
    box.appendChild(chip);
  }
  const row = $('pFinishedRow');
  row.classList.toggle('hidden', b.status !== 'finished');
  const input = $<HTMLInputElement>('pFinished');
  input.max = todayIso();
  input.value = b.finishedOn ?? '';
}

/** Saves typed notes now if a save is waiting for the pause to end. */
function flushNotes(): void {
  if (!notesPending) return;
  notesPending = false;
  clearTimeout(saveTimer);
  hooks.onChange();
}

function resetDelete(): void {
  delArm = false;
  clearTimeout(delTimer);
  $('pDelete').textContent = 'Delete';
}

export function initPanel(h: PanelHooks): void {
  hooks = h;
  $('close').addEventListener('click', h.onClose);
  const notes = $<HTMLTextAreaElement>('pNotes');
  notes.addEventListener('input', () => {
    if (!current) return;
    current.notes = notes.value;
    clearTimeout(saveTimer);
    notesPending = true;
    saveTimer = window.setTimeout(flushNotes, 300);
  });
  // Closing the tab inside the 300 ms pause would lose the last words typed.
  addEventListener('pagehide', flushNotes);
  const finished = $<HTMLInputElement>('pFinished');
  finished.addEventListener('change', () => {
    if (!current || current.status !== 'finished') return;
    const date = isoDate(finished.value);
    if (date) current.finishedOn = date;
    else delete current.finishedOn;
    h.onChange();
  });
  $('pEdit').addEventListener('click', () => current && h.onEdit(current));
  $('pExport').addEventListener('click', () => current && h.onExport(current));
  $('pDelete').addEventListener('click', () => {
    if (!current) return;
    if (!delArm) {
      delArm = true;
      $('pDelete').textContent = 'Tap again to confirm';
      delTimer = window.setTimeout(resetDelete, 3000);
      return;
    }
    resetDelete();
    h.onDelete(current);
  });
}

export function fillPanel(b: Book): void {
  // An armed Delete belongs to the book it was armed on, not to whichever is opened next.
  if (current !== b) resetDelete();
  current = b;
  // The panel takes its colour from the book's spine, so the open book and the page about it match.
  const look = spineLook(b);
  panel.style.setProperty('--tint', `hsl(${look.h} ${look.s}% ${look.l}%)`);
  const cover = $<HTMLImageElement>('pCover');
  cover.classList.toggle('hidden', !b.cover);
  if (b.cover) cover.src = b.cover;
  $('pGenre').textContent = b.genre;
  $('pTitle').textContent = b.title;
  const by = b.author ? 'by ' + b.author : '';
  $('pAuthor').textContent = b.year ? (by ? `${by} · ${b.year}` : String(b.year)) : by;
  $('pSummary').textContent = b.summary || 'No summary yet. Use Edit details to add one.';
  $<HTMLTextAreaElement>('pNotes').value = b.notes;
  renderStars(b);
  renderStatus(b);
}

/**
 * Opens the panel on a book. With `focus` (list opens) keyboard focus moves to the Close button and the element that had it is remembered,
 * so closing puts focus back there if it is still in the panel: a keyboard user who opened a book from the list lands in the panel, not 500 rows away.
 * Pointer taps on the canvas and shelf keyboard moves pass `focus = false`: focus stays where the arrow keys work.
 */
export function showPanel(b: Book, focus = true): void {
  const wasOpen = panel.classList.contains('open');
  fillPanel(b);
  panel.classList.add('open');
  if (!focus) return;
  if (!wasOpen) {
    const active = document.activeElement;
    opener = active instanceof HTMLElement && active !== document.body ? active : null;
  }
  $('close').focus();
}

export function hidePanel(): void {
  current = null;
  panel.classList.remove('open');
  resetDelete();
  const back = opener;
  opener = null;
  // Give focus back only if it is still where the panel put it (inside the panel) or nowhere (body). If the person has since moved to
  // another field, for example the search box that closed this panel by typing, that field keeps it.
  const now = document.activeElement;
  const stillHere = !now || now === document.body || panel.contains(now);
  // The opener may also be gone (the list was redrawn while the panel was open); then focus stays where the browser put it.
  if (back?.isConnected && stillHere) back.focus();
}
