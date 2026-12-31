import type { KnitClient, KnitPutSubscriptionInput, KnitSubscription } from "@webbel/knit-core";
/** Default channels applied to new subscriptions. */
export interface KnitSubscriptionDefaults {
  emailEnabled: boolean;
  pushEnabled: boolean;
}

export interface SubscriptionsSnapshot {
  items: KnitSubscription[];
  defaults: KnitSubscriptionDefaults;
  isLoading: boolean;
  isUpdating: boolean;
  error: string | null;
  loadedUserKey: string | null;
}

const DEFAULT_CHANNELS: KnitSubscriptionDefaults = {
  emailEnabled: true,
  pushEnabled: false,
};

const INITIAL_SNAPSHOT: SubscriptionsSnapshot = {
  items: [],
  defaults: DEFAULT_CHANNELS,
  isLoading: false,
  isUpdating: false,
  error: null,
  loadedUserKey: null,
};

/**
 * Shared cache of subscriptions and default channels across all components inside a KnitProvider.
 * Deduplicates GET /v1/subscriptions calls and reflects mutations or auto-subscriptions immediately.
 */
export class SubscriptionsCache {
  private snapshot: SubscriptionsSnapshot = INITIAL_SNAPSHOT;
  private listeners = new Set<() => void>();
  private inFlight: { userKey: string; generation: number; promise: Promise<void> } | null = null;
  private currentUserKey: string | null = null;
  private generation = 0;

  constructor(private readonly client: KnitClient) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): SubscriptionsSnapshot => this.snapshot;

  private setSnapshot(patch: Partial<SubscriptionsSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const l of this.listeners) l();
  }

  reset() {
    this.generation += 1;
    this.currentUserKey = null;
    this.inFlight = null;
    this.snapshot = INITIAL_SNAPSHOT;
    for (const l of this.listeners) l();
  }

  async ensureLoaded(userKey: string | null, formatError: (err: unknown) => string) {
    if (this.currentUserKey !== userKey) {
      this.generation += 1;
      this.inFlight = null;
      this.currentUserKey = userKey;
    }
    if (!userKey) {
      if (this.snapshot.items.length > 0 || this.snapshot.loadedUserKey !== null) {
        this.snapshot = INITIAL_SNAPSHOT;
        for (const l of this.listeners) l();
      }
      return;
    }
    if (this.snapshot.loadedUserKey === userKey) return;
    if (this.inFlight?.userKey === userKey) {
      return this.inFlight.promise;
    }
    return this.refresh(userKey, formatError);
  }

  async refresh(userKey: string | null, formatError: (err: unknown) => string): Promise<void> {
    if (!userKey) {
      this.reset();
      return;
    }
    const isSwitchingUser =
      this.currentUserKey !== userKey ||
      (this.snapshot.loadedUserKey !== null && this.snapshot.loadedUserKey !== userKey);
    if (isSwitchingUser) {
      this.generation += 1;
      this.inFlight = null;
      this.currentUserKey = userKey;
    }
    if (this.inFlight?.userKey === userKey) {
      return this.inFlight.promise;
    }
    const generation = this.generation;
    if (isSwitchingUser) {
      this.snapshot = { ...INITIAL_SNAPSHOT, isLoading: true, error: null };
      for (const l of this.listeners) l();
    } else {
      this.setSnapshot({ isLoading: true, error: null });
    }
    const run = async (): Promise<void> => {
      try {
        const res = await this.client.listSubscriptions();
        if (this.generation !== generation || this.currentUserKey !== userKey) return;
        this.setSnapshot({
          items: res.items,
          defaults: res.defaults ?? DEFAULT_CHANNELS,
          loadedUserKey: userKey,
          isLoading: false,
          error: null,
        });
      } catch (err) {
        if (this.generation !== generation || this.currentUserKey !== userKey) return;
        this.setSnapshot({
          isLoading: false,
          error: formatError(err),
        });
      } finally {
        if (this.inFlight?.promise === promise) {
          this.inFlight = null;
        }
      }
    };
    const promise = run();
    this.inFlight = { userKey, generation, promise };
    return promise;
  }

  /** Silently refetch only when subscription state has already been loaded (e.g., after creating a post or reply). */
  async refreshIfLoaded(): Promise<void> {
    if (!this.currentUserKey || this.snapshot.loadedUserKey !== this.currentUserKey) return;
    const userKey = this.currentUserKey;
    const generation = this.generation;
    try {
      const res = await this.client.listSubscriptions();
      if (this.generation !== generation || this.currentUserKey !== userKey) return;
      this.setSnapshot({
        items: res.items,
        defaults: res.defaults ?? DEFAULT_CHANNELS,
      });
    } catch {
      // Do not surface background refresh failures as UI errors.
    }
  }

  /** Drops the last failure, so that it is not shown as the result of the next operation. */
  clearError = () => {
    if (this.snapshot.error !== null) this.setSnapshot({ error: null });
  };

  async putSubscription(
    input: KnitPutSubscriptionInput,
    formatError: (err: unknown) => string,
  ): Promise<KnitSubscription | null> {
    const userKey = this.currentUserKey;
    const generation = this.generation;
    this.setSnapshot({ isUpdating: true, error: null });
    try {
      const res = await this.client.putSubscription(input);
      if (this.generation !== generation || this.currentUserKey !== userKey) return null;
      const exists = this.snapshot.items.some((s) => s.id === res.subscription.id);
      const nextItems = exists
        ? this.snapshot.items.map((s) => (s.id === res.subscription.id ? res.subscription : s))
        : [...this.snapshot.items, res.subscription];
      this.setSnapshot({ items: nextItems, isUpdating: false });
      return res.subscription;
    } catch (err) {
      if (this.generation !== generation || this.currentUserKey !== userKey) return null;
      this.setSnapshot({ isUpdating: false, error: formatError(err) });
      return null;
    }
  }

  async deleteSubscription(id: string, formatError: (err: unknown) => string): Promise<boolean> {
    const userKey = this.currentUserKey;
    const generation = this.generation;
    this.setSnapshot({ isUpdating: true, error: null });
    try {
      await this.client.deleteSubscription(id);
      if (this.generation !== generation || this.currentUserKey !== userKey) return false;
      this.setSnapshot({
        items: this.snapshot.items.filter((s) => s.id !== id),
        isUpdating: false,
      });
      return true;
    } catch (err) {
      if (this.generation !== generation || this.currentUserKey !== userKey) return false;
      this.setSnapshot({ isUpdating: false, error: formatError(err) });
      return false;
    }
  }
}
