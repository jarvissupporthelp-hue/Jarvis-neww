import { canonicalSkill, cvFields, stages, type Profile, type Project, type MentorRequest } from "./rules.ts";

type Row = Record<string, unknown>;
const row = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const string = (v: unknown): v is string => typeof v === "string";
const text = (v: unknown): string => string(v) ? v.trim() : "";
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(string);
const date = (v: unknown) => string(v) && Number.isFinite(Date.parse(v));
const stage = (v: unknown) => string(v) && stages.some(s => s === v);
const file = (v: unknown) => row(v) && string(v.name) && string(v.data);
const list = (v: unknown, check: (v: unknown) => boolean) => Array.isArray(v) && v.every(check);
const map = (v: unknown, check: (v: unknown) => boolean) => row(v) && Object.values(v).every(check);
const link = (v: unknown) => string(v) && (!v || URL.canParse(v) && ["http:", "https:"].includes(new URL(v).protocol));
const project = (v: unknown) => row(v) && string(v.id) && string(v.skill) && string(v.title)
  && [1,2,3].includes(Number(v.level)) && typeof v.level === "number" && link(v.link)
  && typeof v.verified === "boolean" && (v.file === undefined || file(v.file));
const request = (v: unknown) => row(v) && string(v.id) && string(v.mentorId) && string(v.message) && date(v.at)
  && ["pending","accepted","declined"].some(status => v.status === status);
const application = (v: unknown) => row(v) && stage(v.stage) && string(v.notes)
  && list(v.history, item => row(item) && stage(item.stage) && date(item.at));

export type CareerSnapshot = { role: "student"; profile: Profile; completed: string[] } | {
  role: "staff" | "mentor"; review: { userId: string; projects: Project[]; requests: MentorRequest[] }[];
};
export function isCareerProfile(v: unknown): v is Profile {
  if (!row(v) || !row(v.cv)) return false;
  const cv = v.cv;
  return cvFields.every(field => string(cv[field])) && map(v.applications, application) && list(v.projects, project)
    && map(v.internship, item => row(item) && strings(item.documents) && string(item.report))
    && map(v.practice, item => row(item) && string(item.answer) && typeof item.rating === "number" && Number.isInteger(item.rating) && item.rating >= 1 && item.rating <= 5)
    && list(v.requests, request) && (v.uploadedCv === undefined || file(v.uploadedCv))
    && (v.completedSkills === undefined || strings(v.completedSkills));
}

export function readCareerSnapshot(v: unknown): CareerSnapshot | null {
  if (!row(v)) return null;
  if (v.role === "student") return isCareerProfile(v.profile) && strings(v.completed) ? {role:"student",profile:v.profile,completed:v.completed} : null;
  if (v.role !== "staff" && v.role !== "mentor") return null;
  if (!list(v.review, item => row(item) && string(item.userId) && list(item.projects, project) && list(item.requests, request))) return null;
  return v as CareerSnapshot;
}

export function confirmsCareerSave(value: unknown, previous: Profile, input: Row): value is {profile: Profile} {
  if (!row(value) || !isCareerProfile(value.profile)) return false;
  const next = value.profile, id = text(input.id);
  switch (input.action) {
    case "cv": {
      const cv = input.cv;
      return row(cv) && cvFields.every(field => string(cv[field]) && next.cv[field] === text(cv[field]));
    }
    case "application": {
      const saved = Object.hasOwn(next.applications,id) ? next.applications[id] : undefined;
      return !!saved && saved.stage === input.stage && (input.notes === undefined || saved.notes === text(input.notes));
    }
    case "internship": {
      const saved = Object.hasOwn(next.internship,id) ? next.internship[id] : undefined;
      return !!saved && strings(input.documents) && saved.report === text(input.report)
        && saved.documents.length === new Set(input.documents).size && input.documents.every(doc => saved.documents.includes(doc));
    }
    case "upload-cv": return !!next.uploadedCv && next.uploadedCv.name === text(input.name) && next.uploadedCv.data === text(input.data);
    case "remove-cv": return next.uploadedCv === undefined;
    case "skill-completion": {
      const skill = canonicalSkill(text(input.skill));
      return !!skill && typeof input.complete === "boolean" && ((next.completedSkills ?? []).includes(skill) === input.complete);
    }
    case "project": {
      const existing = new Set(previous.projects.map(p => p.id));
      const source = input.file;
      return next.projects.some(p => !existing.has(p.id) && p.skill === canonicalSkill(text(input.skill))
        && p.title === text(input.title) && p.level === Number(input.level) && p.link === text(input.link)
        && (row(source) ? p.file?.name === text(source.name) && p.file?.data === text(source.data) : !p.file));
    }
    default: return false;
  }
}

export function confirmsCareerReview(value: unknown): value is {ok:true} {
  return row(value) && value.ok === true;
}
