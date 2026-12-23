import { createClient } from "@supabase/supabase-js";
import { authorize } from "@/lib/authorization";

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

// Authorization runs before any request parsing so signed-out callers always get 401.
async function gate(request: Request) {
  const caller = await authorize(request, ["admin"]);
  return caller.ok ? caller.userId : reply({ error: "Active admin access required." }, caller.status);
}

async function run(request: Request, action: string, data: object, actor: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const authorization = request.headers.get("authorization");
  if (!url || !key || !authorization) return reply({ error: "Admin service unavailable." }, 503);

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  const rpc = action === "user_role" || action === "admin_status" ? "manage_membership" : "admin_workspace";
  const result = await supabase.rpc(rpc, { p_action: action, p_data: data });
  if (!result.error) return reply(action === "list" ? { ...result.data, actor } : result.data);

  const code = result.error.code;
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
  const input = await request.json().catch(() => null);
  const actions = ["user_role", "admin_status", "user_status", "user_group", "group", "semester", "course", "offering", "assign", "unassign"];
  if (!actions.includes(input?.action) || !input?.data || typeof input.data !== "object" || Array.isArray(input.data)) {
    return reply({ error: "Invalid admin action." }, 400);
  }
  return run(request, input.action, input.data, actor);
}
