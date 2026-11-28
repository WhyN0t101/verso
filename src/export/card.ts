import type {Book} from '../types';
import {SANS, SERIF, drawCover, roundRect, wrapAll, wrapLines} from '../textures/draw';
import {cardQuote, centerOffset, fitCover} from './layout';
import {finishedLabel} from '../data/books';
import {themeById, type ThemeId} from './themes';

export type CardFormat = 'post' | 'story' | 'square';
export const SIZES: Record<CardFormat, [number, number]> = {post: [1080, 1350], story: [1080, 1920], square: [1080, 1080]};
const PLANK_H = 26;
/** Margin around the card's text; the header baseline sits PAD + 8 from the top. */
export const CARD_PAD = 84;

/** Draws the shareable card. Fonts must already be loaded; `cover` must be same-origin so the canvas stays untainted. */
export function drawCard(b: Book, fmt: CardFormat, cover: HTMLImageElement | null, themeId: ThemeId = 'classic'): HTMLCanvasElement {
  const [W, H] = SIZES[fmt];
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  const theme = themeById(themeId);
  theme.paint(g, W, H, b);
  const acc = theme.accent(b);
  const pad = CARD_PAD;
  g.textBaseline = 'alphabetic';
  g.font = `500 28px ${SANS}`;
  g.fillStyle = acc;
  g.textAlign = 'left';
  g.fillText('Verso', pad, pad + 8);
  g.textAlign = 'right';
  g.fillText(b.genre, W - pad, pad + 8, W / 2 - pad);

  const square = fmt === 'square';
  const idealCover = fmt === 'story' ? 820 : square ? 700 : 540;
  const aspect = cover ? cover.naturalWidth / cover.naturalHeight : b.d / b.h;
  const face = cover ?? drawCover(b, Math.round(b.d * 520), Math.round(b.h * 520));
  const cy = fmt === 'story' ? 200 : square ? 175 : 150;

  // Text is measured first so the cover can give way to it instead of text being cut off.
  const align: CanvasTextAlign = square ? 'left' : 'center';
  const quote = cardQuote(b);
  const nfs = square ? 32 : fmt === 'story' ? 42 : 38;
  const nlh = nfs * 1.38;
  const bottom = H - pad - 54;
  const shelfGap = theme.plank ? PLANK_H : 0;

  // Square keeps its side-by-side layout: the cover is fixed and the text column fills the rest.
  let ch = idealCover;
  let cw = Math.min(ch * aspect, W - pad * 2);
  const textW = square ? W - pad - (pad + cw + 64) : W - pad * 2;
  const maxTL = square ? 4 : 2;
  let tfs = square ? 54 : fmt === 'story' ? 72 : 64;
  g.font = `700 ${tfs}px ${SERIF}`;
  while (wrapAll(g, b.title, textW).length > maxTL && tfs > 34) {
    tfs -= 2;
    g.font = `700 ${tfs}px ${SERIF}`;
  }
  const titleLines = wrapLines(g, b.title, textW, maxTL);
  g.font = `500 ${square ? 30 : 34}px ${SANS}`;
  const authorLines = b.author ? wrapLines(g, 'by ' + b.author, textW, 2) : [];
  const finished = finishedLabel(b.finishedOn);
  const finishedH = finished ? (square ? 40 : 46) : 0;
  const starsH = b.rating > 0 ? (square ? 66 : 70) : 0;
  const authorH = authorLines.length * (square ? 40 : 44);
  const headH = starsH + titleLines.length * tfs * 1.14 + 6 + authorH + finishedH + 40;

  g.font = `italic 400 ${nfs}px ${SERIF}`;
  const wantLines = quote ? Math.min(wrapAll(g, quote.text, textW).length, fmt === 'story' ? 10 : 7) : 0;
  let quoteLines: number;
  if (square) {
    quoteLines = Math.max(0, Math.min(wantLines, Math.floor((bottom - (cy + 40 + headH)) / nlh)));
  } else {
    const fit = fitCover({
      top: cy,
      bottom,
      fixedBelow: 78 + shelfGap + headH,
      quoteLineH: nlh,
      wantLines,
      minCover: Math.round(idealCover * 0.78),
      idealCover,
      maxCover: Math.round(idealCover * 1.2),
    });
    ch = fit.cover;
    cw = Math.min(ch * aspect, W - pad * 2);
    quoteLines = fit.quoteLines;
  }

  // The text block under the cover (or beside it, on Square) is as tall as it is; whatever is left over goes above and below.
  const textH = headH + quoteLines * nlh;
  const contentH = square ? Math.max(ch, 40 + textH) : ch + 78 + shelfGap + textH - 40;
  const top = cy + centerOffset(cy, bottom, contentH);
  const cx = square ? pad : (W - cw) / 2;
  g.save();
  g.shadowColor = 'rgba(0,0,0,.6)';
  g.shadowBlur = theme.shadow;
  g.shadowOffsetY = theme.shadow / 2;
  roundRect(g, cx, top, cw, ch, 10);
  g.fillStyle = '#000';
  g.fill();
  g.restore();
  g.save();
  roundRect(g, cx, top, cw, ch, 10);
  g.clip();
  g.drawImage(face, cx, top, cw, ch);
  const hg = g.createLinearGradient(cx, 0, cx + cw * 0.1, 0);
  hg.addColorStop(0, 'rgba(0,0,0,.35)');
  hg.addColorStop(0.35, 'rgba(255,255,255,.16)');
  hg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hg;
  g.fillRect(cx, top, cw * 0.1, ch);
  g.restore();
  if (theme.plank) drawPlank(g, square ? pad / 2 : 36, top + ch, square ? cx + cw + pad / 2 : W - 36);

  const tx = square ? cx + cw + 64 : W / 2;
  let y = square ? top + 40 : top + ch + 78 + shelfGap;
  g.textAlign = align;

  if (b.rating > 0) {
    g.font = `40px ${SANS}`;
    const sw = 48;
    const startX = align === 'center' ? tx - (sw * 5) / 2 : tx;
    g.textAlign = 'left';
    for (let i = 0; i < 5; i++) {
      g.fillStyle = acc;
      g.globalAlpha = i < b.rating ? 1 : 0.22;
      g.fillText('★', startX + i * sw, y);
    }
    g.globalAlpha = 1;
    g.textAlign = align;
    y += starsH;
  }
  g.font = `700 ${tfs}px ${SERIF}`;
  g.fillStyle = theme.ink;
  for (const l of titleLines) {
    g.fillText(l, tx, y);
    y += tfs * 1.14;
  }
  y += 6;
  g.font = `500 ${square ? 30 : 34}px ${SANS}`;
  g.fillStyle = theme.mute;
  for (const l of authorLines) {
    g.fillText(l, tx, y + 10);
    y += square ? 40 : 44;
  }
  if (finished) {
    g.font = `500 ${square ? 28 : 30}px ${SANS}`;
    g.fillStyle = acc;
    g.fillText(finished, tx, y + 16);
    y += finishedH;
  }
  y += 40;
  if (quote && quoteLines > 0) {
    g.font = `italic 400 ${nfs}px ${SERIF}`;
    g.fillStyle = theme.ink;
    // Wrapped again with the line budget so a quote that does not fit ends in an ellipsis.
    for (const l of wrapLines(g, quote.text, textW, quoteLines)) {
      g.fillText(l, tx, y);
      y += nlh;
    }
  }
  g.textAlign = 'center';
  g.font = `500 26px ${SANS}`;
  g.fillStyle = theme.mute;
  g.fillText('Shelved with Verso', W / 2, H - pad + 6);
  return c;
}

function drawPlank(g: CanvasRenderingContext2D, x0: number, y: number, x1: number): void {
  // The plank throws a soft shadow down the wall, so it reads as fixed in front of it.
  const cast = g.createLinearGradient(0, y + PLANK_H, 0, y + PLANK_H + 46);
  cast.addColorStop(0, 'rgba(0,0,0,.5)');
  cast.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = cast;
  g.fillRect(x0, y + PLANK_H, x1 - x0, 46);
  const grad = g.createLinearGradient(0, y, 0, y + PLANK_H);
  grad.addColorStop(0, '#9a6a3f');
  grad.addColorStop(1, '#5a3a1f');
  g.fillStyle = grad;
  g.fillRect(x0, y, x1 - x0, PLANK_H);
  // Grain along the plank, from a fixed seed so a card renders the same each time.
  let seed = 17;
  for (let i = 0; i < 40; i++) {
    seed = (seed * 9301 + 49297) % 233280;
    g.fillStyle = i % 2 ? 'rgba(255,225,170,.08)' : 'rgba(30,15,5,.18)';
    g.fillRect(x0 + (seed / 233280) * (x1 - x0), y + 4 + (i % 5) * 4, 40 + (i % 7) * 30, 1.5);
  }
  g.fillStyle = 'rgba(255,230,180,.35)';
  g.fillRect(x0, y, x1 - x0, 3);
  g.fillStyle = 'rgba(0,0,0,.35)';
  g.fillRect(x0, y + PLANK_H - 3, x1 - x0, 3);
}
