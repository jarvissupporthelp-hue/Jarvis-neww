// Keep catalog data and mutations scoped to the session that initiated them.
// In particular, an old administrator response must never populate a new session.
export type CatalogMessage = "" | "saved" | "duplicate" | "invalid" | "conflict" | "refused" | "network" | "load" | "savedRefresh" | "unverified";
export type CatalogState<T> = { data?: T; busy: boolean; message: CatalogMessage };
type Operations<T> = {
  read: (token: string | null) => Promise<T>;
  write: (token: string, op: string, payload: Record<string, string>) => Promise<string | null>;
  verify: (before:T, after:T, op:string, payload:Record<string,string>)=>boolean;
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
  async function read(version: number, message: CatalogMessage = "", verify?: (data:T)=>boolean) {
    if (!current(version) || token === undefined) return false;
    try {
      const data = await operations.read(token);
      if (!current(version)) return false;
      const verified = message === "saved" && verify?.(data) === true;
      publish({ data, busy: false, message: message === "saved" && !verified ? "unverified" : message });
      return verified;
    } catch {
      if (current(version)) publish({ busy: false, message: message === "saved" || message === "unverified" ? "savedRefresh" : "load" });
      return false;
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
      const version = generation, before=state.data;
      publish({ ...state, busy: true, message: "" });
      let message: CatalogMessage;
      try {
        const error = await operations.write(token, op, payload);
        message = error === null ? "saved" : error === "23505" ? "duplicate"
          : error === "22023" ? "invalid" : error === "PT409" ? "conflict" : error === "unverified" ? "unverified" : "refused";
      } catch {
        message = "network";
      }
      if (!current(version)) return false;
      // Keep the action disabled until fresh permissions and catalog arrive.
      const verified=await read(version, message, data=>operations.verify(before,data,op,payload));
      return current(version)&&verified;
    },
    dispose() { disposed = true; ++generation; token = undefined; },
  };
}
