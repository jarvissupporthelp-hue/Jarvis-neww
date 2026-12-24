import { parseJsonRequest } from "@/lib/api-json";
import { createClient } from "@supabase/supabase-js";
import { createStudyClient } from "@/lib/study-context";
import { authorize } from "@/lib/authorization";
import { invitationAcceptedMessage, isInvitationApproval, isPendingInvitationList } from "@/lib/invitation-payloads";

function reply(message: string, status: number) {
  return Response.json({ message }, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  const caller = await authorize(request, ["admin"]);
  if (!caller.ok) return reply("Active admin access required.", caller.status);

  const authorization = request.headers.get("authorization");
  const client = authorization && createStudyClient(authorization);
  if (!client) return reply("Invitation service unavailable.", 503);

  const { data, error } = await client.rpc("pending_account_invitations");
  if (error) return reply("Could not load pending invitations.", error.code === "42501" ? 403 : 503);
  if (!isPendingInvitationList(data)) return reply("Could not load pending invitations.", 503);
  return Response.json({ invitations: data }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const caller = await authorize(request, ["admin"]);
  if (!caller.ok) return reply("Active admin access required.", caller.status);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const origin = process.env.JARVIS_AUTH_ORIGIN ?? new URL(request.url).origin;
  if (!url || (!secret && !publishable)) return reply("Invitation delivery is not configured.", 503);

  const parsed = await parseJsonRequest(request, 8 * 1024, error => reply(error.message, error.status));
  if (!parsed.ok) return parsed.response;
  const input = parsed.input;
  const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  const role = input?.role;
  const group = role === "student" ? input?.groupId : null;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || (role !== "student" && role !== "lecturer")
    || (role === "student" && (typeof group !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(group)))) {
    return reply("Enter a valid email, role and student group.", 400);
  }

  // The edge fallback uses Supabase's own service-role key. Only retry an
  // unauthorized approval write: it could not have saved or sent an invitation.
  async function inviteViaEdge() {
    try {
      const response = await fetch(new URL("/functions/v1/jarvis-invite", url!), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": request.headers.get("Authorization") ?? "",
          "apikey": publishable!,
        },
        body: JSON.stringify({ email, role, groupId: group, redirectTo: new URL("/account?flow=invite", origin).toString() }),
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      const body = await response.json().catch(() => null);
      if (response.ok) {
        const message = invitationAcceptedMessage(body);
        return message ? reply(message, 200)
          : reply("Could not verify invitation delivery. Check the pending list and retry with the same details if needed.", 503);
      }
      const message = typeof body?.message === "string" && body.message.trim() ? body.message : "Supabase invitation service is unavailable.";
      return reply(message, response.status >= 400 && response.status <= 599 ? response.status : 503);
    } catch {
      return reply("Could not verify invitation delivery. Check the pending list and retry with the same details if needed.", 503);
    }
  }

  if (!secret) return inviteViaEdge();

  const supabase = createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: init?.signal
      ? AbortSignal.any([init.signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000) }) },
  });

  const { error: approvalError, status: approvalStatus } = await supabase.from("account_invitations").upsert(
    { email, role, student_group_id: group },
    { onConflict: "email", ignoreDuplicates: true },
  );
  if (approvalError && approvalStatus === 401 && publishable) return inviteViaEdge();
  if (approvalError?.code === "23503") return reply("Student group does not exist.", 400);
  if (approvalError) return reply("Could not save the approval.", 503);

  const { data: approval, error: lookupError } = await supabase.from("account_invitations")
    .select("role, student_group_id, activated_at").eq("email", email).single();
  if (lookupError || !isInvitationApproval(approval)) return reply("Could not verify the approval.", 503);
  if (approval.activated_at || approval.role !== role || approval.student_group_id !== group) {
    return reply("This email already has an active or different approval.", 409);
  }

  const { data: invited, error } = await supabase.auth.admin.inviteUserByEmail(email, {
    redirectTo: new URL("/account?flow=invite", origin).toString(),
  });
  if (error?.code === "email_exists" || error?.code === "user_already_exists") {
    const recovery = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: new URL("/account?flow=recovery", origin).toString(),
    });
    return recovery.error
      ? reply("Approval saved. Could not send the account recovery email.", recovery.error.status === 429 ? 429 : 502)
      : reply("Account recovery email sent. The recipient can set a password and finish JARVIS activation.", 200);
  }
  if (error) {
    return reply("Approval saved. Invitation delivery failed. Retry after checking email settings.", 502);
  }
  if (!invited?.user?.id) return reply("Could not verify invitation delivery. Check the pending list and retry with the same details if needed.", 503);
  return reply("Invitation sent.", 200);
}
