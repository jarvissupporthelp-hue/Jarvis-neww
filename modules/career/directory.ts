import { teachingMatches } from "../../lib/teaching-workspace.ts";
import { postings } from "./catalog.ts";
import { canonicalSkill } from "./rules.ts";

export type OpportunityFilters = {
  query: string; type: string; location: string; skill: string; deadline: string; boardOnly: boolean;
};

export function matchesOpportunity(job: typeof postings[number], filters: OpportunityFilters, saved: boolean) {
  return (!filters.type || job.type === filters.type) && (!filters.location || job.location === filters.location)
    && (!filters.deadline || job.deadline <= filters.deadline)
    && (!filters.skill || job.requirements.some(requirement => canonicalSkill(requirement) === filters.skill))
    && (!filters.boardOnly || saved)
    && teachingMatches(filters.query, job.title, job.employer, job.location, ...job.requirements,
      ...job.requirements.map(requirement => canonicalSkill(requirement) ?? requirement));
}
