type Listener = () => void;

/**
 * Registry of who renders the owner panel placed on the page. Open/close state is single, so
 * even if several are placed (e.g. several lists), only the first one registered renders
 */
export class OwnerPanelHosts {
  private hosts: string[] = [];
  private readonly listeners = new Set<Listener>();

  constructor(private readonly onEmpty: () => void) {}

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** ID of the registrant in charge of rendering */
  getSnapshot = (): string | null => this.hosts[0] ?? null;

  register = (id: string): (() => void) => {
    this.hosts = [...this.hosts, id];
    this.emit();
    return () => {
      this.hosts = this.hosts.filter((h) => h !== id);
      this.emit();
      // Wait for a reattach (e.g. React StrictMode) before reporting that the renderer is gone
      queueMicrotask(() => {
        if (this.hosts.length === 0) this.onEmpty();
      });
    };
  };

  private emit(): void {
    for (const l of this.listeners) l();
  }
}
