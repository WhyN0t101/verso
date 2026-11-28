import type {Book} from '../types';
import {state} from '../state';
import {matches} from '../search';
import {$} from '../util';

let watching = false;

/** Shows which row is the open book: a mark for the eye (see .list-row[aria-current] in style.css) and aria-current for a screen reader. */
export function markOpenRow(): void {
  for (const item of $('listView').children) {
    const btn = item.children[0];
    const id = btn?.getAttribute('data-id');
    if (!btn || !id) continue;
    if (id === state.sel) btn.setAttribute('aria-current', 'true');
    else btn.removeAttribute('aria-current');
  }
}

/** Flat, cheap-to-render alternative to the 3D shelf: used without WebGL. */
export function renderList(onOpen: (id: string) => void): void {
  const ul = $('listView');
  ul.replaceChildren();
  // The panel opening or closing is the only signal main.ts gives (body.book-open); the rows follow it without a re-render.
  if (!watching && typeof MutationObserver !== 'undefined') {
    watching = true;
    new MutationObserver(markOpenRow).observe(document.body, {attributes: true, attributeFilter: ['class']});
  }
  const shown = state.books.filter((b) => matches(b, state.q, state.status, state.section?.genres ?? null));
  for (const b of shown) {
    // role=list needs listitem children, and a button must not take that role itself.
    const item = document.createElement('div');
    item.setAttribute('role', 'listitem');
    item.appendChild(row(b, onOpen));
    ul.appendChild(item);
  }
  if (!shown.length) {
    // Inside role=list every child must be a listitem.
    const p = document.createElement('p');
    p.className = 'list-empty';
    p.setAttribute('role', 'listitem');
    p.textContent = state.books.length ? 'No book matches your search.' : 'Your shelf is empty. Add your first book to start.';
    ul.appendChild(p);
  }
  markOpenRow();
}

function row(b: Book, onOpen: (id: string) => void): HTMLElement {
  const li = document.createElement('button');
  li.className = 'list-row' + (state.picked.has(b.id) ? ' picked' : '');
  li.type = 'button';
  li.setAttribute('data-id', b.id);
  // Select mode ticks rows; the colour alone is not enough for a screen reader.
  if (state.selecting) li.setAttribute('aria-pressed', String(state.picked.has(b.id)));
  const title = document.createElement('span');
  title.className = 'list-title';
  title.textContent = b.title;
  const meta = document.createElement('span');
  meta.className = 'list-meta';
  meta.textContent = [b.author, b.genre].filter(Boolean).join(' · ');
  const stars = document.createElement('span');
  stars.className = 'list-stars';
  stars.textContent = b.rating ? '★'.repeat(b.rating) : '';
  // A plain span cannot take a name (ARIA 1.2); role=img can, and keeps the glyphs from being read aloud.
  if (b.rating) {
    stars.setAttribute('role', 'img');
    stars.setAttribute('aria-label', `${b.rating} ${b.rating === 1 ? 'star' : 'stars'}`);
  }
  li.append(title, meta, stars);
  li.addEventListener('click', () => {
    onOpen(b.id);
    markOpenRow();
  });
  return li;
}
