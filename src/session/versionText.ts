// How an app version is written for players: "0.1.1" is "0.1.01" (patch padded to two digits).
// Pure text, no interface imports, so both the session layer and the interface can use it.

export interface VersionDisplay {
  /** The large part: "0.1", or the whole label when it is not a version number ("dev"). */
  big: string;
  /** The small part: ".01", ".12", or "" when there is none. */
  small: string;
  /** The whole label as one line of text: "0.1.01". */
  text: string;
}

/** The build's commit hash (the part after "+") is not shown. */
export function versionDisplay(full: string): VersionDisplay {
  const label = full.trim();
  const plus = label.indexOf('+');
  const bare = plus >= 0 ? label.slice(0, plus) : label;
  const m = /^(\d+)\.(\d+)\.(\d+)(.*)$/.exec(bare);
  if (!m) {
    const big = bare || 'dev';
    return { big, small: '', text: big };
  }
  const big = `${Number(m[1])}.${Number(m[2])}`;
  const small = `.${String(Number(m[3])).padStart(2, '0')}${m[4]}`;
  return { big, small, text: big + small };
}

/** The release of an app version: "0.2.3" for "0.2.3+abc1234" (builds of one release play together). */
export function releaseOf(full: string): string {
  const label = full.trim();
  const plus = label.indexOf('+');
  return plus >= 0 ? label.slice(0, plus) : label;
}

/** Whether two app versions are the same release (their builds may differ). */
export function sameRelease(a: string, b: string): boolean {
  return releaseOf(a) === releaseOf(b);
}

/**
 * Whether two app versions are the very same build: the release and the build part after "+" (the
 * commit the build was made from, vite.config.ts). Only the same build plays in one room: code can
 * be published again under an unchanged version number, so an old tab and a fresh tab of "0.2.03" may
 * run different simulations.
 */
export function sameBuild(a: string, b: string): boolean {
  return a.trim() === b.trim();
}

/**
 * Said to a page that may not join because the host runs another build: both versions as the start
 * menu shows them, or, for two builds of one release, that the copies differ. `hostApp` null: an
 * older host that does not say its version.
 */
export function versionMismatchText(hostApp: string | null, mine: string): string {
  const me = versionDisplay(mine).text;
  if (hostApp && sameRelease(hostApp, mine)) {
    return `The host is on a different copy of ${me} than you. Everyone refresh the page, then join again.`;
  }
  const host = hostApp ? `on ${versionDisplay(hostApp).text}` : 'on another version';
  return `The host is ${host} and you are on ${me}. Everyone refresh the page, then join again.`;
}
