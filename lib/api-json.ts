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

// Keep the route's existing response envelope while sharing consistent limits.
export async function parseJsonRequest(request: Request, maxBytes = 32 * 1024,
  onError = (error: JsonInputError) => privateJson({ error: error.message }, error.status)) {
  try {
    return { ok: true as const, input: await readJsonObject(request, maxBytes) };
  } catch (error) {
    if (error instanceof JsonInputError) return { ok: false as const, response: onError(error) };
    throw error;
  }
}

// Multipart parsing must not allocate an arbitrarily large body when the
// Content-Length header is absent or inaccurate (for example, chunked uploads).
export async function readBoundedFormData(request: Request, maxBytes: number) {
  const tooLarge = () => new JsonInputError("Request body is too large.", 413);
  const malformed = () => new JsonInputError("Invalid form data.", 400);
  if (Number(request.headers.get("content-length")) > maxBytes) throw tooLarge();
  const contentType = request.headers.get("content-type");
  if (!contentType || !/^multipart\/form-data(?:;|$)/i.test(contentType)) throw malformed();
  const reader = request.body?.getReader();
  if (!reader) throw malformed();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {});
        throw tooLarge();
      }
      chunks.push(value);
    }
    const body = new Uint8Array(bytes);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return await new Response(body, { headers: { "Content-Type": contentType } }).formData();
  } catch (error) {
    if (error instanceof JsonInputError) throw error;
    throw malformed();
  } finally {
    reader.releaseLock();
  }
}

export async function parsePdfForm(request: Request, maxBytes: number) {
  try {
    return { ok: true as const, form: await readBoundedFormData(request, maxBytes + 65_536) };
  } catch (error) {
    if (error instanceof JsonInputError) return {
      ok: false as const, response: privateJson({ error: error.status === 413 ? "Choose a PDF up to 4 MB." : error.message }, error.status),
    };
    throw error;
  }
}
