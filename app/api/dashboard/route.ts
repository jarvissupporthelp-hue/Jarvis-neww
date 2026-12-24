import { createStudyClient } from "@/lib/study-context";
import { assignmentDeadlines, type AssignmentDeadline } from "@/lib/course-assignments";
import { authorize } from "@/lib/authorization";
import { isDashboardPayload, isDeadlinePayload } from "@/lib/workspace-payloads";

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  const caller = await authorize(request, ["student"]);
  if (!caller.ok) return reply({ error: "Active student access required." }, caller.status);

  const authorization = request.headers.get("authorization");
  const supabase = authorization && createStudyClient(authorization);
  if (!supabase) return reply({ error: "Dashboard unavailable." }, 503);
  const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Yerevan", dateStyle: "short" }).format(new Date());
  const [dashboard, deadlines] = await Promise.all([
    supabase.rpc("student_dashboard"),
    assignmentDeadlines(supabase).gte("due_on", localDate).limit(10).returns<AssignmentDeadline[]>(),
  ]);
  const { data, error } = dashboard;
  if (error?.code === "42501") return reply({ error: "Active student access required." }, 403);
  if (error || !isDashboardPayload(data)) return reply({ error: "Dashboard unavailable." }, 503);
  return reply({ ...data, assignmentDeadlines: deadlines.error || !isDeadlinePayload(deadlines.data) ? null : deadlines.data });
}
