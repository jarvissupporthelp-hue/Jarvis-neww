import type { gradeQuestions, publicQuizQuestions } from "./course-quizzes";

type Questions = NonNullable<ReturnType<typeof publicQuizQuestions>>;
type Result = NonNullable<ReturnType<typeof gradeQuestions>>;
type CourseReference = { id: string; code: string; name: string; semester: string };
export type CourseQuiz = { id: string; name: string; semester: string; questions: Questions };

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function nonempty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function questionId(value: unknown): value is string {
  return nonempty(value) && !Object.hasOwn(Object.prototype, value);
}

export function readQuizQuestions(value: unknown, expectedCount?: number): Questions | null {
  if (!Array.isArray(value) || !value.length || (expectedCount !== undefined && value.length !== expectedCount)) return null;
  const ids = new Set<string>();
  for (const question of value) {
    if (!record(question) || !questionId(question.id) || ids.has(question.id)
      || !nonempty(question.topic) || !nonempty(question.prompt)
      || !Array.isArray(question.options) || question.options.length < 2
      || !question.options.every(nonempty) || new Set(question.options).size !== question.options.length) return null;
    ids.add(question.id);
  }
  return value as Questions;
}

export function readCourseReferences(value: unknown): CourseReference[] | null {
  if (!Array.isArray(value)) return null;
  const ids = new Set<string>();
  for (const item of value) {
    if (!record(item) || !nonempty(item.id) || ids.has(item.id)
      || !nonempty(item.code) || !nonempty(item.name) || !nonempty(item.semester)) return null;
    ids.add(item.id);
  }
  return value as CourseReference[];
}

export function readCourseQuizzes(value: unknown): CourseQuiz[] | null {
  if (!Array.isArray(value)) return null;
  const ids = new Set<string>();
  for (const quiz of value) {
    if (!record(quiz) || !nonempty(quiz.id) || ids.has(quiz.id)
      || !nonempty(quiz.name) || !nonempty(quiz.semester) || !readQuizQuestions(quiz.questions)) return null;
    ids.add(quiz.id);
  }
  return value as CourseQuiz[];
}

export function readQuizResult(value: unknown, questions: Questions, answers: readonly {id: string; choice: number}[]): Result | null {
  if (!record(value) || !Number.isInteger(value.score) || !Array.isArray(value.feedback)
    || value.feedback.length !== questions.length || answers.length !== questions.length
    || !Array.isArray(value.practiceTopics) || !value.practiceTopics.every(nonempty)) return null;
  let score = 0;
  const topics = new Set<string>();
  for (let index = 0; index < questions.length; index++) {
    const question = questions[index], answer = answers[index], item = value.feedback[index];
    if (!record(item) || item.id !== question.id || answer.id !== question.id || item.topic !== question.topic
      || !Number.isInteger(answer.choice) || answer.choice < 0 || answer.choice >= question.options.length
      || typeof item.correct !== "boolean" || typeof item.correctAnswer !== "string"
      || !question.options.includes(item.correctAnswer) || !nonempty(item.explanation)
      || item.correct !== (question.options[answer.choice] === item.correctAnswer)) return null;
    if (item.correct) score++;
    else topics.add(question.topic);
  }
  if (score !== value.score || value.practiceTopics.length !== topics.size
    || new Set(value.practiceTopics).size !== topics.size || !value.practiceTopics.every(topic => topics.has(topic))) return null;
  return value as Result;
}
