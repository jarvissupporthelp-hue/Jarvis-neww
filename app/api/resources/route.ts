import { parseJsonRequest, parsePdfForm } from "@/lib/api-json";
import { authorize } from "@/lib/authorization";
import { createStudyClient } from "@/lib/study-context";
import { indexCoursePdf } from "@/lib/course-pdf-index";
import { hasPdfMarkers, maxPdfBytes, readResourceOfferings, readCourseResources, matchingResourceId } from "@/lib/course-resources";
import { decodePrivatePdf } from "@/lib/lecturer-payloads";
import { indexInChroma } from "@/lib/chroma-retrieval";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "private, no-store" };
const listFields = "id,offering_id,title,filename,size_bytes,index_status";

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers });
}

async function access(request: Request, roles: ("lecturer" | "student")[]) {
  const caller = await authorize(request, roles);
  if (!caller.ok) return reply({ error: "Authorized course access required." }, caller.status);
  const token = request.headers.get("authorization");
  const client = token && createStudyClient(token);
  return client ? { client } : reply({ error: "Course resources unavailable." }, 503);
}

export async function GET(request: Request) {
  const auth = await access(request, ["student", "lecturer"]);
  if (auth instanceof Response) return auth;
  const params = new URL(request.url).searchParams;
  const id = params.get("file");
  const offering = params.get("course");
  if (id !== null) {
    if (!uuid.test(id)) return reply({ error: "PDF not found." }, 404);
    const { data, error } = await auth.client.rpc("read_course_pdf", { p_id: id });
    if (error) return reply({ error: "Could not load the PDF." }, 503);
    if (data === null) return reply({ error: "PDF not found." }, 404);
    const bytes = decodePrivatePdf(data);
    if (!bytes) return reply({ error: "Could not load the PDF." }, 503);
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": "attachment; filename=course-resource.pdf",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (offering === null) {
    const { data, error } = await auth.client.from("course_offerings")
      .select("id,course:courses!inner(name),group:student_groups!inner(name),semester:semesters!inner(name)").order("id");
    const courses = readResourceOfferings(data);
    return error || !courses ? reply({ error: "Could not load your courses." }, 503) : reply({ courses });
  }
  if (!uuid.test(offering)) return reply({ error: "Course not found." }, 404);
  const { data: course, error: courseError } = await auth.client.from("course_offerings")
    .select("id").eq("id", offering).maybeSingle();
  if (courseError) return reply({ error: "Could not load the course." }, 503);
  if (!course) return reply({ error: "Course not found." }, 404);
  if (!matchingResourceId(course.id, offering)) return reply({ error: "Could not load the course." }, 503);
  const { data, error } = await auth.client.from("course_resources").select(listFields)
    .eq("offering_id", offering).order("published_at", { ascending: false }).order("id");
  const resources = readCourseResources(data, offering);
  return error || !resources ? reply({ error: "Could not load course resources." }, 503) : reply({ resources });
}

export async function POST(request: Request) {
  const auth = await access(request, ["lecturer"]);
  if (auth instanceof Response) return auth;
  const parsedForm = await parsePdfForm(request, maxPdfBytes);
  if (!parsedForm.ok) return parsedForm.response;
  const form = parsedForm.form;
  const id = form?.get("id");
  const offering = form?.get("offeringId");
  const title = form?.get("title");
  const file = form?.get("pdf");
  if (typeof id !== "string" || !uuid.test(id) || typeof offering !== "string" || !uuid.test(offering)
    || typeof title !== "string" || !title.trim() || title.trim().length > 120) {
    return reply({ error: "Enter a resource title and choose a course." }, 400);
  }
  if (!(file instanceof File) || !/\.pdf$/i.test(file.name) || file.name.length > 180
    || /[\x00-\x1f\x7f]/.test(file.name) || (file.type && file.type !== "application/pdf")) {
    return reply({ error: "Choose a PDF file." }, 400);
  }
  if (!file.size || file.size > maxPdfBytes) return reply({ error: "Choose a nonempty PDF up to 4 MB." }, 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasPdfMarkers(bytes)) return reply({ error: "This file does not look like a complete PDF." }, 400);
  const { data: publishedId, error } = await auth.client.rpc("publish_course_pdf", {
    p_id: id, p_offering_id: offering, p_title: title.trim(), p_filename: file.name,
    p_base64: Buffer.from(bytes).toString("base64"),
  });
  if (error?.code === "42501") return reply({ error: "You can publish only for a course group you teach." }, 403);
  if (error?.code === "23505") return reply({ error: "This upload was already used for another resource. Select the PDF again." }, 409);
  if (error?.code?.startsWith("22") || error?.code === "23514") return reply({ error: "Choose a valid PDF and resource title." }, 400);
  if (error || !matchingResourceId(publishedId, id)) return reply({ error: "Could not publish the PDF. Retry with the same file and title." }, 503);
  const status = await indexCoursePdf(auth.client, id, bytes).catch(() => null);
  const chromaIndexed = await indexInChroma(id, offering, title.trim(), bytes).catch(() => false);
  return reply({
    id, offering_id: offering, title: title.trim(), filename: file.name,
    size_bytes: file.size, index_status: status ?? "pending", chroma_indexed: chromaIndexed,
  }, 201);
}


export async function PATCH(request: Request) {
  const auth = await access(request, ["lecturer"]);
  if (auth instanceof Response) return auth;
  const parsed = await parseJsonRequest(request, 8 * 1024);
  if (!parsed.ok) return parsed.response;
  const input = parsed.input;
  const id = input?.id;
  if (typeof id !== "string" || !uuid.test(id)) return reply({ error: "PDF not found." }, 404);

  const { data, error } = await auth.client.rpc("read_course_pdf", { p_id: id });
  if (error) return reply({ error: "Could not load the PDF." }, 503);
  if (data === null) return reply({ error: "PDF not found." }, 404);
  const bytes = decodePrivatePdf(data);
  if (!bytes) return reply({ error: "Could not load the PDF." }, 503);
  const status = await indexCoursePdf(auth.client, id, bytes).catch(() => null);
  if (status) {
    const resource = await auth.client.from("course_resources").select("offering_id,title").eq("id", id).maybeSingle();
    if (resource.data) await indexInChroma(id, resource.data.offering_id, resource.data.title, bytes).catch(() => false);
  }
  return status ? reply({ index_status: status }) : reply({ error: "Could not save the PDF index. Try again." }, 503);
}
