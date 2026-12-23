// No menu of the browser on a long press, except on text that is there to be copied. The rest of the touch
// rules (no selection, no zoom on a double tap) are styles: app.css, with the same exceptions.

export const SELECTABLE = 'input, textarea, .room-code, .chat-list';

export function noLongPressMenu(doc: Document): void {
  doc.addEventListener('contextmenu', (e) => {
    if (!(e.target instanceof Element && e.target.closest(SELECTABLE))) e.preventDefault();
  });
  // Older iPhones do not know touch-action for pinching.
  doc.addEventListener('gesturestart', e => e.preventDefault());
}
