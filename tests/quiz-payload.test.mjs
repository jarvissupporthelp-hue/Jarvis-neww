import assert from "node:assert/strict";
import test from "node:test";
import { gradeQuiz, quizQuestions, gradeQuestions, publicQuizQuestions } from "../lib/course-quizzes.ts";
import { readQuizQuestions, readCourseQuizzes, readQuizResult } from "../lib/quiz-payload.ts";
import { practiceQuestions } from "../lib/practice-quiz-questions.ts";
import { practiceQuizzes } from "../lib/practice-quiz-catalog.ts";

const questions = quizQuestions("DEMO-NET");
const answers = questions.map(({id}, index) => ({id, choice:[0,0,2][index]}));
const result = gradeQuiz("DEMO-NET", answers);

test("quiz readers reject incomplete, duplicated or unusable questions and malformed course lists", () => {
  assert.equal(readQuizQuestions(questions), questions);
  for (const invalid of [null, [], [{}], [null], [questions[0], questions[0]], [{...questions[0],id:"constructor"}], [{...questions[0],options:["x","x"]}], [{...questions[0],options:null}]])
    assert.equal(readQuizQuestions(invalid), null);
  assert.equal(readQuizQuestions(questions,30), null);
  const quiz = {id:"course",name:"Networking",semester:"Semester 1",questions};
  assert.deepEqual(readCourseQuizzes([]), []);
  assert.deepEqual(readCourseQuizzes([quiz]), [quiz]);
  for (const invalid of [null, [null], [quiz,quiz], [{...quiz,questions:[]}], [{...quiz,name:null}]])
    assert.equal(readCourseQuizzes(invalid), null);
});

test("grading acknowledgments must match all submitted questions, choices, score and practice topics", () => {
  assert.equal(readQuizResult(result,questions,answers), result);
  for (const invalid of [null, {}, {...result,score:3}, {...result,feedback:[]}, {...result,feedback:[...result.feedback].reverse()}, {...result,practiceTopics:[]},
    {...result,feedback:[{...result.feedback[0],correct:true},...result.feedback.slice(1)]},
    {...result,feedback:[{...result.feedback[0],correctAnswer:"not an option"},...result.feedback.slice(1)]}])
    assert.equal(readQuizResult(invalid,questions,answers), null);
  assert.equal(readQuizResult(result,questions,[...answers].reverse()), null);
});

test("all 100 real practice quiz question and scoring responses pass the same client validation", () => {
  for (const quiz of practiceQuizzes) {
    const bank = practiceQuestions(quiz.id);
    const questions = publicQuizQuestions(bank);
    const answers = bank.map(q=>({id:q.id,choice:(q.answer+1)%q.options.length}));
    const grade = gradeQuestions(bank,answers);
    assert.equal(readQuizQuestions(questions,30),questions);
    assert.equal(readQuizResult(grade,questions,answers),grade);
  }
});
