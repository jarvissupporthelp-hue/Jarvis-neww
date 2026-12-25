import { parseJsonRequest } from "@/lib/api-json";
import { createStudyClient } from "@/lib/study-context";
import { authorize } from "@/lib/authorization";
import { readTimetable, timetableChangeId, validTimetableDate } from "@/lib/workspace-payloads";

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

// Authorization runs before any request parsing so signed-out callers always get 401.
async function gate(request: Request, roles: readonly ("student" | "lecturer" | "admin")[]) {
  const caller = await authorize(request, roles);
  return caller.ok ? null : reply({ error: "Authorized JARVIS access required." }, caller.status);
}

async function run(request: Request, action: "list" | "save" | "remove", data: Record<string, unknown>) {
  const authorization = request.headers.get("authorization");
  const supabase = authorization && createStudyClient(authorization);
  if (!supabase) return reply({ error: "Timetable service unavailable." }, 503);

  const result = await supabase.rpc("timetable", { p_action: action, p_data: data });
  if (!result.error) {
    const value = action === "list" && typeof data.week === "string" ? readTimetable(result.data, data.week) :
      action !== "list" ? timetableChangeId(result.data, action, data) : null;
    return value === null ? reply({ error: "Could not confirm the timetable result. Refresh before retrying." }, 503) :
      reply(action === "list" ? value : { id: value });
  }

  const { code = "", message } = result.error;
  if (!code && action !== "list") return reply({ error: "Could not confirm the timetable change. Refresh before retrying." }, 503);
  if (code === "23P01") return reply({ error: message }, 409);
  if (code === "42501") return reply({ error: "Authorized JARVIS access required." }, 403);
  if (code === "P0002") return reply({ error: "Lesson no longer exists." }, 404);
  if (code === "22023") return reply({ error: message }, 400);
  if (code.startsWith("22") || code.startsWith("23")) return reply({ error: "Check the lesson details." }, 400);
  return reply({ error: "Timetable service unavailable." }, 503);
}

export async function GET(request: Request) {
  const denied = await gate(request, ["student", "lecturer", "admin"]);
  if (denied) return denied;
  const week = new URL(request.url).searchParams.get("week");
  if (!validTimetableDate(week)) return reply({ error: "Choose a week." }, 400);
  return run(request, "list", { week });
}

export async function POST(request: Request) {
  const denied = await gate(request, ["admin"]);
  if (denied) return denied;
  const parsed = await parseJsonRequest(request, 32 * 1024);
  if (!parsed.ok) return parsed.response;
  const input = parsed.input;
  if (!["save", "remove"].includes(input?.action) || !input?.data
    || typeof input.data !== "object" || Array.isArray(input.data)) {
    return reply({ error: "Invalid timetable action." }, 400);
  }
  return run(request, input.action, input.data);
}
