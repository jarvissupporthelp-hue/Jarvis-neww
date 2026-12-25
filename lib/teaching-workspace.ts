export type TeachingSection = "overview"|"assignments"|"resources"|"profile"|"private";
export function teachingSectionFromHash(hash:string):TeachingSection {
  switch(hash){
    case "#publish-assignment":case "#published-assignments":case "#assignments":return "assignments";
    case "#course-pdf-resources":case "#resources":return "resources";
    case "#teaching-profile":case "#profile":return "profile";
    case "#private-materials":case "#private":return "private";
    default:return "overview";
  }
}
const normalized=(s:string)=>s.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase();
export function teachingMatches(query:string,...fields:string[]) {
  const text=normalized(fields.join(" "));
  return normalized(query).trim().split(/\s+/).filter(Boolean).every(word=>text.includes(word));
}
export function yerevanTimestamp(now:Date=new Date()) {
  return new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Yerevan",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(now).replace(" ","T");
}
export function isPastDeadline(item:{due_on:string;due_at:string},now:string) {
  return item.due_on+"T"+item.due_at.slice(0,8)<now;
}
