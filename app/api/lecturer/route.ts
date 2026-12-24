import { parseJsonRequest } from "@/lib/api-json";
import { authorize } from "@/lib/authorization";
import { createStudyClient } from "@/lib/study-context";

import { isOffering, isAssignment, validRows } from "@/lib/lecturer-payloads";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function access(request: Request) {
  const caller = await authorize(request, ["lecturer"]);
  if (!caller.ok) return reply({ error: "Active lecturer access required." }, caller.status);
  const token = request.headers.get("authorization");
  const client = token && createStudyClient(token);
  return client || reply({ error: "Lecturer workspace unavailable." }, 503);
}

export async function GET(request: Request) {
  const client = await access(request);
  if (client instanceof Response) return client;
  const id = new URL(request.url).searchParams.get("course");
  if (id && !uuid.test(id)) return reply({ error: "Assigned course not found." }, 404);

  const courses = client.from("course_offerings")
    .select("id,course:courses!inner(name,code),group:student_groups!inner(name),semester:semesters!inner(name),lecturer_assignments!inner()");
  if (!id) {
    const result = await courses.order("id");
    if (result.error || !validRows(result.data, item => isOffering(item))) return reply({ error: "Could not load assigned courses." }, 503);
    return reply({ courses: result.data });
  }

  const [course, assignments] = await Promise.all([
    courses.eq("id", id).maybeSingle(),
    client.from("course_assignments").select("id,offering_id,title,brief,due_on,due_at")
      .eq("offering_id", id).order("due_on").order("due_at").order("id"),
  ]);
  if (course.error || assignments.error) return reply({ error: "Could not load the course page." }, 503);
  if (course.data === null) return reply({ error: "Assigned course not found." }, 404);
  if (!isOffering(course.data, id) || !validRows(assignments.data, item => isAssignment(item, id)))
    return reply({ error: "Could not load the course page." }, 503);
  return reply({ course: course.data, assignments: assignments.data });
}

export async function POST(request: Request) {
  const client = await access(request);
  if (client instanceof Response) return client;
  const parsed = await parseJsonRequest(request, 32 * 1024);
  if (!parsed.ok) return parsed.response;
  const input = parsed.input;
  if (typeof input?.id !== "string" || !uuid.test(input.id)
    || typeof input.offeringId !== "string" || !uuid.test(input.offeringId)
    || typeof input.title !== "string" || !input.title.trim() || input.title.trim().length > 120
    || typeof input.brief !== "string" || !input.brief.trim() || input.brief.trim().length > 4000
    || typeof input.dueOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input.dueOn)
    || typeof input.dueAt !== "string" || !/^\d{2}:\d{2}$/.test(input.dueAt)) {
    return reply({ error: "Enter a title, assignment brief, and deadline." }, 400);
  }
  const { data, error } = await client.rpc("publish_course_assignment", {
    p_id: input.id, p_offering_id: input.offeringId, p_title: input.title, p_brief: input.brief,
    p_due_on: input.dueOn, p_due_at: input.dueAt,
  });
  if (!error) {
    const published = Array.isArray(data) && data.length === 1 ? data[0] : data;
    if (!isAssignment(published, input.offeringId, input.id))
      return reply({ error: "Could not confirm publication. Retry with the same details." }, 503);
    return reply(published);
  }
  if (error.code === "42501") return reply({ error: "You can publish only for a course group you teach." }, 403);
  if (error.code === "23505") return reply({ error: error.message }, 409);
  if (error.code?.startsWith("22") || error.code === "23514") {
    return reply({ error: "Enter a valid brief and a future deadline in Yerevan time." }, 400);
  }
  return reply({ error: "Could not publish the assignment. Try again." }, 503);
}
