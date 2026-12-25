import { lazy, type ComponentType } from "react";

// A screen loaded on demand. React.lazy remembers a failed download for good,
// and after a redeploy the old file name no longer exists at all: only a page
// load helps then. So: try twice, then reload the page (the session token
// gives the seat back), then give up and let the error boundary show.

export class ChunkLoadError extends Error {
  constructor(cause: unknown) {
    super("A screen of the app could not be downloaded", { cause });
    this.name = "ChunkLoadError";
  }
}

const RELOAD_KEY = "anime_who_chunk_reload";
// A second failure this soon after a reload means reloading doesn't help.
const RELOAD_GUARD_MS = 60_000;
const RETRY_DELAY_MS = 600;

// Reloads the page unless that was just tried. False: the caller must cope.
export function reloadOnce(
  now = Date.now(),
  storage: () => Pick<Storage, "getItem" | "setItem"> = () => sessionStorage,
  reload = () => window.location.reload(),
): boolean {
  // Offline, a reload would only replace the app with the browser's error page.
  if (navigator.onLine === false) return false;
  try {
    const last = Number(storage().getItem(RELOAD_KEY) ?? 0);
    if (now - last < RELOAD_GUARD_MS) return false;
    storage().setItem(RELOAD_KEY, String(now));
  } catch {
    return false; // no storage, no way to stop a reload loop
  }
  reload();
  return true;
}

export async function loadScreen<M>(load: () => Promise<M>, reload: () => boolean = reloadOnce): Promise<M> {
  try {
    return await load();
  } catch {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    try {
      return await load();
    } catch (err) {
      // The page is going away: keep the loading screen until then.
      if (reload()) return new Promise<M>(() => {});
      throw new ChunkLoadError(err);
    }
  }
}

export function lazyScreen<M, P>(load: () => Promise<M>, pick: (module: M) => ComponentType<P>) {
  return lazy(() => loadScreen(load).then((m) => ({ default: pick(m) })));
}
