import type { AdminUser, AdminWorkspacePayload } from "./workspace-payloads";

export const roleLabel = (role:string) => role==="admin"?"Administrator":role==="lecturer"?"Lecturer":"Student";
export const statusLabel = (status:string) => status==="active"?"Active":status==="disabled"?"Disabled":"Pending";
export type UserSort = "name"|"email"|"role"|"status"|"group";
export function sortAdminUsers(users:AdminUser[], groups:AdminWorkspacePayload["groups"], sort:UserSort, descending:boolean, locale:string) {
  const names=new Map(groups.map(g=>[g.id,g.name]));
  const field=(u:AdminUser)=>sort==="name"?u.display_name||u.email:sort==="email"?u.email:sort==="role"?u.role:sort==="status"?u.status:names.get(u.student_group_id??"")??"";
  const collator=new Intl.Collator(locale,{sensitivity:"base",numeric:true});
  return [...users].sort((a,b)=>(descending?-1:1)*collator.compare(field(a),field(b))||collator.compare(a.email,b.email)||a.id.localeCompare(b.id));
}
export function pageSlice<T>(items:T[],page:number,size:number) {
  const pages=Math.max(1,Math.ceil(items.length/size)),current=Math.max(0,Math.min(page,pages-1));
  return {items:items.slice(current*size,(current+1)*size),page:current,pages,from:items.length?current*size+1:0,to:Math.min((current+1)*size,items.length)};
}
export function adminCounts(users:AdminUser[]) {
  const result={total:users.length,active:0,pending:0,disabled:0,student:0,lecturer:0,admin:0};
  for(const u of users){if(u.status==="active"||u.status==="pending"||u.status==="disabled")result[u.status]++;if(u.role==="student"||u.role==="lecturer"||u.role==="admin")result[u.role]++}
  return result;
}
const clean=(s:string)=>s.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().trim();
export function matchesAdminText(query:string,...fields:string[]) {
  const text=clean(fields.join(" "));
  return clean(query).split(/\s+/).filter(Boolean).every(word=>text.includes(word));
}
export type AuditItem=AdminWorkspacePayload["audit"][number];
export function auditActionKey(action:string) {
  const cleanAction=action.split(":")[0].replace(/\s+[\u00b7-]\s+.*/,"").trim();
  return cleanAction;
}
const actionLabels:Record<string,string>={user_role:"Role changed",user_status:"Account status changed",admin_status:"Administrator status changed",user_group:"Student group changed",assign:"Course assigned",unassign:"Course unassigned",group:"Student group saved",course:"Course saved",offering:"Offering created",timetable:"Timetable changed","library request":"Library access requested","library grant":"Library access granted","library approve":"Library request approved","library deny":"Library request declined","library revoke":"Library access revoked","library add":"Book added","library remove":"Book removed","library restore":"Book restored"};
export function auditActionLabel(action:string) {
  const key=auditActionKey(action);
  return actionLabels[key]??key.replaceAll("_"," ").replaceAll("\u00b7","-");
}
export function auditRecordNames(data:AdminWorkspacePayload) {
  const map=new Map<string,string>();
  for(const u of data.users)map.set(u.id,u.display_name?u.display_name+" ("+u.email+")":u.email);
  for(const g of data.groups)map.set(g.id,g.name+" ("+g.code+")");
  for(const c of data.courses)map.set(c.id,c.name+" ("+c.code+")");
  for(const o of data.offerings)map.set(o.id,o.label);
  for(const s of data.semesters)map.set(s.id,s.name);
  return map;
}
export function filterAudit(data:AdminWorkspacePayload,query:string,action:string,actor:string,descending=true) {
  const names=auditRecordNames(data);
  return data.audit.filter(entry=>(!action||auditActionKey(entry.action)===action)&&(!actor||entry.actor_id===actor)
    &&matchesAdminText(query,entry.action,auditActionLabel(entry.action),names.get(entry.actor_id)??entry.actor_id,names.get(entry.resource_id)??entry.resource_id,entry.actor_id,entry.resource_id))
    .sort((a,b)=>(descending?-1:1)*(Date.parse(a.created_at)-Date.parse(b.created_at))||a.id.localeCompare(b.id));
}
