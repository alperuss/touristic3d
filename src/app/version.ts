/**
 * An update of the site replaces all its files. A page opened before that (or an index.html still in the browser's cache) finds neither
 * its workers nor its vehicles any more. Then it is loaded again: the address brings the visitor back to the same place.
 */
const own = import.meta.url, KEY = 't3d.renewed'; // one reload a minute at most: servers can disagree for a while after an update

/** true: this page is out of date and is being loaded again */
export async function renewed(): Promise<boolean> {
  if (!import.meta.env.PROD) return false;
  try {
    if ((await fetch(own, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(6000) })).status !== 404 || Date.now() - Number(sessionStorage.getItem(KEY)) < 60000) return false;
    sessionStorage.setItem(KEY, String(Date.now())); location.reload(); return true;
  } catch { return false; } // no connection, or no storage to count the reloads
}
/** parts that are loaded later (vehicles, underground stations) */
export function watch() { window.addEventListener('vite:preloadError', () => void renewed()); }
