// Keep request limits independent of an optional Content-Length header.
export class JsonInputError extends Error {
  readonly status: 400 | 413;
  constructor(message: string, status: 400 | 413) { super(message); this.status = status; }
}

export async function readJsonObject(request: Request, maxBytes = 32 * 1024) {
  const advertised = request.headers.get("content-length");
  const tooLarge = () => new JsonInputError("Request body is too large.", 413);
  const malformed = () => new JsonInputError("Invalid JSON object.", 400);
  if (advertised !== null && Number(advertised) > maxBytes) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw malformed();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let content = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {});
        throw tooLarge();
      }
      content += decoder.decode(value, { stream: true });
    }
    const value = JSON.parse(content + decoder.decode());
    if (!value || typeof value !== "object" || Array.isArray(value)) throw malformed();
    return value;
  } catch (error) {
    if (error instanceof JsonInputError) throw error;
    throw malformed();
  } finally {
    reader.releaseLock();
  }
}

export function privateJson(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}
