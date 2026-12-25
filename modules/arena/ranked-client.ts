import { getAccessToken } from "@/lib/browser-supabase";

export class ArenaRequestError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export async function arenaRequest<T>(path: string, parse: (value: unknown) => T | null, input?: unknown, signal?: AbortSignal): Promise<T> {
  const token = await getAccessToken().catch(() => undefined);
  if (!token) throw new ArenaRequestError("signin");

  const response = await fetch(path, {
    method: input ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      ...(input ? { "Content-Type": "application/json" } : {}),
    },
    body: input ? JSON.stringify(input) : undefined,
    cache: "no-store",
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000),
  });
  const data = await response.json().catch(() => null);
  if (response.status === 401) throw new ArenaRequestError("signin");
  if (response.status === 403) throw new ArenaRequestError("access");
  if (!response.ok) throw new ArenaRequestError(typeof data?.error === "string" ? data.error : "unavailable");
  const result = parse(data);
  if (!result) throw new ArenaRequestError("unavailable");
  return result;
}

export function arenaErrorCode(error: unknown) {
  return error instanceof ArenaRequestError ? error.code : "unavailable";
}
