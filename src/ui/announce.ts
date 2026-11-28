let region: HTMLElement | null = null;

/** The one small polite live region of the page, made on first use. Hidden from view by position, not by display, so screen readers still read it. */
function liveRegion(): HTMLElement {
  if (region) return region;
  const el = document.createElement('div');
  el.id = 'announcer';
  el.setAttribute('role', 'status');
  // Property assignments, not a style attribute: the page's Content-Security-Policy refuses inline style attributes.
  Object.assign(el.style, {position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap'});
  document.body.appendChild(el);
  return (region = el);
}

/**
 * Says `msg` to screen readers, once. For things that change without focus moving (a keyboard move on the shelf,
 * a result count), never for hover. Saying the same text twice in a row still speaks, because the region is cleared first.
 */
export function announce(msg: string): void {
  const el = liveRegion();
  el.textContent = '';
  // A change from empty to text is what assistive technology reports; setting both at once can be merged away.
  setTimeout(() => (el.textContent = msg), 50);
}
