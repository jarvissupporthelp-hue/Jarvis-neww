import { parseJsonRequest } from "@/lib/api-json";
import { createStudyClient } from "@/lib/study-context";
import { authorize } from "@/lib/authorization";
import { adminChangeId, readAdminWorkspace } from "@/lib/workspace-payloads";

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

// Authorization runs before any request parsing so signed-out callers always get 401.
async function gate(request: Request) {
  const caller = await authorize(request, ["admin"]);
  return caller.ok ? caller.userId : reply({ error: "Active admin access required." }, caller.status);
}

async function run(request: Request, action: string, data: Record<string, unknown>, actor: string) {
  const authorization = request.headers.get("authorization");
  const supabase = authorization && createStudyClient(authorization);
  if (!supabase) return reply({ error: "Admin service unavailable." }, 503);

  const rpc = action === "user_role" || action === "admin_status" ? "manage_membership" : "admin_workspace";
  const result = await supabase.rpc(rpc, { p_action: action, p_data: data });
  if (!result.error) {
    if (action === "list") {
      const snapshot = result.data && readAdminWorkspace({ ...result.data, actor }, actor);
      return snapshot ? reply(snapshot) : reply({ error: "Admin service unavailable." }, 503);
    }
    // A write RPC normally returns the affected ID. An empty response is not
    // confirmation that a change was saved; do not report success.
    const id = adminChangeId(result.data, action, data);
    return id ? reply({ id }) : reply({ error: "Could not confirm the admin change. Refresh before retrying." }, 503);
  }

  const code = result.error.code ?? "";
  if (!code && action !== "list") return reply({ error: "Could not confirm the admin change. Refresh before retrying." }, 503);
  if (code === "42501") return reply({ error: "Active admin access required." }, 403);
  if (code === "PT409") return reply({ error: result.error.message }, 409);
  if (code === "23505") return reply({ error: "That record or assignment already exists." }, 409);
  if (code === "P0002") return reply({ error: "The record was not found or cannot be changed." }, 404);
  if (code.startsWith("22") || code.startsWith("23")) {
    return reply({ error: "Check the form values and selected records." }, 400);
  }
  return reply({ error: "Admin service unavailable." }, 503);
}

export async function GET(request: Request) {
  const actor = await gate(request);
  if (typeof actor !== "string") return actor;
  return run(request, "list", {}, actor);
}

export async function POST(request: Request) {
  const actor = await gate(request);
  if (typeof actor !== "string") return actor;
  const parsed = await parseJsonRequest(request, 32 * 1024);
  if (!parsed.ok) return parsed.response;
  const input = parsed.input;
  if (input?.action === "semester") return reply({ error: "University semesters are fixed." }, 403);
  const actions = ["user_role", "admin_status", "user_status", "user_group", "group", "course", "offering", "assign", "unassign"];
  if (!actions.includes(input?.action) || !input?.data || typeof input.data !== "object" || Array.isArray(input.data)) {
    return reply({ error: "Invalid admin action." }, 400);
  }
  return run(request, input.action, input.data, actor);
}
