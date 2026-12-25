import { teachingMatches } from "./teaching-workspace.ts";
import type { SavedPlan } from "./study-plan-payloads.ts";

export function matchesSavedPlan(plan: SavedPlan, query: string, filter: string, today: string) {
  return (filter === "all" || (filter === "upcoming" ? plan.exam_date >= today : filter === "past" ? plan.exam_date < today : filter === "draft" && !plan.study_sessions.length))
    && teachingMatches(query, plan.course_name, plan.target_outcome, ...plan.study_plan_topics.map(topic => topic.name));
}

export function orderedSavedPlans(plans: SavedPlan[], today: string) {
  return [...plans].sort((a,b) => Number(b.exam_date >= today) - Number(a.exam_date >= today)
    || (a.exam_date >= today ? a.exam_date.localeCompare(b.exam_date) : b.exam_date.localeCompare(a.exam_date)));
}

export function studyPlanCounts(plans: SavedPlan[], today: string) {
  const sessions = plans.flatMap(plan => plan.study_sessions);
  return {
    plans: plans.length, upcoming: plans.filter(plan => plan.exam_date >= today).length,
    sessions: sessions.length, completed: sessions.filter(session => session.completed_at !== null).length,
  };
}
