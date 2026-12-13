type Listener = () => void;

/**
 * Small store that tells the comment sections, lists and owner panel counts inside the same Provider
 * that an approval, rejection, report handling, block or reply deletion happened. Subscribers refetch when the version changes
 */
export class ModerationSignal {
  private version = 0;
  private readonly listeners = new Set<Listener>();

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): number => this.version;

  /** Report a change and return the new version */
  notify = (): number => {
    this.version += 1;
    for (const l of this.listeners) l();
    return this.version;
  };
}
