// Keep catalog data and mutations scoped to the session that initiated them.
// In particular, an old administrator response must never populate a new session.
export type CatalogMessage = "" | "saved" | "duplicate" | "invalid" | "conflict" | "refused" | "network" | "load" | "savedRefresh";
export type CatalogState<T> = { data?: T; busy: boolean; message: CatalogMessage };
type Operations<T> = {
  read: (token: string | null) => Promise<T>;
  write: (token: string, op: string, payload: Record<string, string>) => Promise<string | null>;
  publish: (state: CatalogState<T>) => void;
};

export function createCatalogSession<T>(operations: Operations<T>) {
  let token: string | null | undefined;
  let generation = 0;
  let disposed = false;
  let state: CatalogState<T> = { busy: true, message: "" };
  const current = (version: number) => !disposed && generation === version;
  function publish(next: CatalogState<T>) {
    state = next;
    operations.publish(next);
  }
  async function read(version: number, message: CatalogMessage = "") {
    if (!current(version) || token === undefined) return;
    try {
      const data = await operations.read(token);
      if (current(version)) publish({ data, busy: false, message });
    } catch {
      if (current(version)) publish({ busy: false, message: message === "saved" ? "savedRefresh" : "load" });
    }
  }
  return {
    session(next: string | null) {
      if (disposed || token === next) return;
      token = next;
      const version = ++generation;
      publish({ busy: true, message: "" });
      // Supabase auth callbacks run under an auth lock. Defer network work
      // until after the synchronous callback returns.
      setTimeout(() => { void read(version); }, 0);
    },
    retry() {
      if (disposed || state.busy || token === undefined) return;
      const version = ++generation;
      publish({ busy: true, message: "" });
      void read(version);
    },
    async act(op: string, payload: Record<string, string>) {
      if (disposed || !token || state.busy || !state.data) return false;
      const version = generation;
      publish({ ...state, busy: true, message: "" });
      let message: CatalogMessage;
      try {
        const error = await operations.write(token, op, payload);
        message = error === null ? "saved" : error === "23505" ? "duplicate"
          : error === "22023" ? "invalid" : error === "PT409" ? "conflict" : "refused";
      } catch {
        message = "network";
      }
      if (!current(version)) return false;
      // Keep the action disabled until fresh permissions and catalog arrive.
      await read(version, message);
      return current(version) && message === "saved";
    },
    dispose() { disposed = true; ++generation; token = undefined; },
  };
}
