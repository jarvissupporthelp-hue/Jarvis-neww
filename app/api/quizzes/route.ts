import { parseJsonRequest } from "@/lib/api-json";
import { authorize } from "@/lib/authorization";
import { quizQuestions, gradeQuiz, publicQuizQuestions, gradeQuestions } from "@/lib/course-quizzes";
import { practiceQuestions } from "@/lib/practice-quiz-questions";
import { createStudyClient } from "@/lib/study-context";

import { readCourseReferences } from "@/lib/quiz-payload";

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function loadCourses(request: Request) {
  const caller = await authorize(request, ["student"]);
  if (!caller.ok) return reply({ error: "Active student access required." }, caller.status);

  const authorization = request.headers.get("authorization");
  const client = authorization && createStudyClient(authorization);
  if (!client) return reply({ error: "Course quizzes are unavailable." }, 503);
  const { data, error } = await client.rpc("student_dashboard");
  if (error?.code === "42501") return reply({ error: "Active student access required." }, 403);
  const courses = readCourseReferences(data?.courses);
  if (error || !courses) return reply({ error: "Course quizzes are unavailable." }, 503);
  return courses;
}

export async function GET(request: Request) {
  const practiceId = new URL(request.url).searchParams.get("practice");
  if (practiceId !== null) {
    const questions = publicQuizQuestions(practiceQuestions(practiceId));
    return questions ? reply({ questions }) : reply({ error: "Practice quiz not found." }, 404);
  }
  const courses = await loadCourses(request);
  if (courses instanceof Response) return courses;
  return reply({
    quizzes: courses.flatMap(({ id, code, name, semester }) => {
      const questions = quizQuestions(code);
      return questions ? [{ id, name, semester, questions }] : [];
    }),
  });
}

export async function POST(request: Request) {
  const parsed = await parseJsonRequest(request, 32 * 1024);
  if (!parsed.ok) return parsed.response;
  const input = parsed.input;
  if (typeof input?.practiceId === "string") {
    const questions = practiceQuestions(input.practiceId);
    if (!questions) return reply({ error: "Practice quiz not found." }, 404);
    const result = gradeQuestions(questions, input.answers);
    return result ? reply(result) : reply({ error: "Choose one answer for each question and submit again." }, 400);
  }
  const courses = await loadCourses(request);
  if (courses instanceof Response) return courses;
  const course = courses.find((item) => item.id === input?.offeringId);
  if (!course) return reply({ error: "Quiz not available for this course." }, 404);
  const result = gradeQuiz(course.code, input.answers);
  if (!result) return reply({ error: "Choose one answer for each question and submit again." }, 400);
  return reply(result);
}
