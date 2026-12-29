// The phone's Back (a button, or a swipe from the edge, right where the thumb steers) would leave the page and with it
// the match. While there is a room, one entry more lies in the browser's history: Back takes that away, and it is put there again.
//
// No DOM here, tested with a made-up history in Vitest; main.ts wires it to the page.

export interface BackParts {
  /** history.pushState with the present address. */
  push: () => void;
  /** Whether there is something to come back from: a room or a match that leaving would cost, or the campaign. */
  holds: () => boolean;
  /** Goes one level up, where Back does that (in the campaign). False: it does not here. */
  up?: () => boolean;
  /** Says how one leaves. */
  tell: () => void;
}

export class BackKey {
  /** Our entry lies on top. */
  private set = false;
  constructor(private readonly parts: BackParts) {}

  /** Something has changed: perhaps there is a room now. (Within a tap: browsers skip entries nobody's tap has made.) */
  look(): void {
    if (this.set || !this.parts.holds()) return;
    this.set = true;
    this.parts.push();
  }

  /** The page's `popstate`. */
  back(): void {
    this.set = false;
    if (!this.parts.holds()) return;
    const went = this.parts.up?.() ?? false;
    this.look();
    if (!went) this.parts.tell();
  }
}
