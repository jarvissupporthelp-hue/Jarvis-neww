import { createClient } from "@supabase/supabase-js";

// Server-only quota mutations use the same trusted service credential as ranked
// Arena. A user's browser bearer token can only read its own allowance.
export function createTokenQuotaClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return null;
  return createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(5000) }) },
  });
}

export async function settleTokenQuota(
  client: NonNullable<ReturnType<typeof createTokenQuotaClient>>,
  studentId: string, requestId: string,
  usage: { inputTokens: number; outputTokens: number; estimatedTokens?: true } | null,
): Promise<boolean> {
  const params = {
    p_student: studentId, p_request: requestId,
    p_input: usage?.inputTokens ?? 0, p_output: usage?.outputTokens ?? 0,
    p_estimated: Boolean(usage?.estimatedTokens), p_release: !usage,
  };
  // Retrying the same settlement is idempotent; it cannot charge twice.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data, error } = await client.rpc("settle_chat_tokens", params);
      if (!error) return data === true;
    } catch { /* An ambiguous network failure can safely be retried once. */ }
  }
  return false;
}
