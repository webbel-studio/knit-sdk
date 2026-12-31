import type { KnitClient, KnitSpace } from "@webbel/knit-core";

type Listener = () => void;

/**
 * Small store that shares the result of `GET /v1/spaces` through the Provider.
 * Whether to show reply buttons (`maxDepth`), the post editor's shape and default reply policy, and the owner panel's space settings all see the same value.
 */
export class SpacesCache {
  private spaces: KnitSpace[] | null = null;
  private inflight: Promise<void> | null = null;
  /** Advanced on every fetch or update. Keeps a stale fetch response from overwriting a later value */
  private seq = 0;
  private readonly listeners = new Set<Listener>();

  constructor(private readonly client: KnitClient) {}

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): KnitSpace[] | null => this.spaces;

  /** Fetch only when not yet fetched and not already fetching */
  ensureLoaded(): void {
    if (this.spaces !== null || this.inflight) return;
    void this.reload();
  }

  /** Refetch. On failure keep the previous value (so checks like the reply button are not blocked) */
  reload(): Promise<void> {
    const seq = ++this.seq;
    const task: Promise<void> = this.client
      .listSpaces()
      .then((res) => {
        if (seq !== this.seq) return;
        this.spaces = res.spaces;
        this.emit();
      })
      .catch(() => {
        // If the fetch fails, features that use space settings just need to run with defaults. Retried on the next ensureLoaded
      })
      .finally(() => {
        if (this.inflight === task) this.inflight = null;
      });
    this.inflight = task;
    return task;
  }

  /**
   * When the session changes (login, logout, user switch), drop the previous user's list and refetch.
   * If the refetch fails, do not keep private spaces the previous user could see (go back to unfetched and retry on the next `ensureLoaded`)
   */
  reset(): void {
    this.seq++;
    this.inflight = null;
    this.spaces = null;
    this.emit();
    void this.reload();
  }

  /** Reflect one updated space (the response of `PATCH /v1/spaces/:key/settings`) */
  upsert(space: KnitSpace): void {
    // If the list is not fetched yet, refetch everything instead of building a one-item list
    if (this.spaces === null) {
      void this.reload();
      return;
    }
    // An in-flight fetch may hold the pre-update value, so discard it
    this.seq++;
    this.inflight = null;
    const exists = this.spaces.some((s) => s.key === space.key);
    this.spaces = exists
      ? this.spaces.map((s) => (s.key === space.key ? space : s))
      : [...this.spaces, space];
    this.emit();
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }
}
