import { books, bookCategories, bookLanguages, libraryFaculties } from "./books.ts";

export type Catalog = {
  books: typeof books;
  hidden: string[];
  state?: "none" | "approved" | "pending" | "denied" | "revoked";
  manager?: boolean;
  archive?: {id:string; title:string}[];
  requests?: {id:string; name:string; email:string|null; state:"pending"|"approved"; reason:string}[];
};
type Row=Record<string,unknown>;
const row=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const text=(v:unknown):v is string=>typeof v==="string"&&v.trim().length>0;
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const unique=(v:unknown[])=>new Set(v).size===v.length;
const known=new Set(books.map(b=>b.id));
const validId=(id:unknown)=>text(id)&&id.length<=200;
const inList=(v:unknown,values:readonly string[])=>typeof v==="string"&&values.includes(v);
const source=(v:unknown)=>typeof v==="string"&&v.length<=1500&&/^https:\/\/([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,63}(\/[^\s\x00-\x1f\x7f]*)?$/.test(v);
export function readCatalog(v:unknown,authenticated:boolean):Catalog|null {
  if(!row(v)||!Array.isArray(v.books)||!Array.isArray(v.hidden)
    ||!v.books.every(b=>row(b)&&uuid(b.id)&&text(b.title)&&text(b.author)&&source(b.source)
      &&inList(b.language,bookLanguages)&&inList(b.category,bookCategories)&&Array.isArray(b.faculties)
      &&b.faculties.every(f=>inList(f,libraryFaculties))&&b.download===undefined)
    ||!unique(v.books.map(b=>b.id.toLowerCase()))
    ||!v.hidden.every(validId)||!unique(v.hidden))return null;
  if(!authenticated) {
    if(v.manager===true||v.state!=null||v.requests!=null||v.archive!=null)return null;
    return {books:v.books,hidden:v.hidden} as Catalog;
  }
  if(typeof v.manager!=="boolean"||(v.state!==null&&!inList(v.state,["none","approved","pending","denied","revoked"])))return null;
  if(v.manager) {
    if(v.state!==null||!Array.isArray(v.archive)||!Array.isArray(v.requests)
      ||!v.archive.every(b=>row(b)&&validId(b.id)&&text(b.title))||!unique(v.archive.map(b=>b.id))
      ||!v.requests.every(r=>row(r)&&uuid(r.id)&&text(r.name)&&(r.email===null||typeof r.email==="string")
        &&inList(r.state,["pending","approved"])&&typeof r.reason==="string")||!unique(v.requests.map(r=>r.id.toLowerCase())))return null;
  }else if(v.archive!==null||v.requests!==null)return null;
  return {books:v.books,hidden:v.hidden,manager:v.manager,state:v.state??undefined,
    archive:v.archive??undefined,requests:v.requests??undefined} as Catalog;
}
export const catalogAcknowledged=(v:unknown)=>row(v)&&v.ok===true;
const visible=(c:Catalog,id:string)=>c.books.some(b=>b.id===id)||(known.has(id)&&!c.hidden.includes(id));
export function catalogChangeVisible(before:Catalog,after:Catalog,op:string,payload:Record<string,string>):boolean {
  const id=payload.id;
  switch(op){
    case "request":return after.state==="pending";
    case "grant":case "approve":return after.manager===true&&after.requests?.some(r=>r.id===id&&r.state==="approved")===true;
    case "deny":case "revoke":return after.manager===true&&before.requests?.some(r=>r.id===id&&r.state===(op==="deny"?"pending":"approved"))===true
      &&after.requests?.some(r=>r.id===id)===false;
    case "add":return after.books.some(b=>!before.books.some(old=>old.id===b.id)&&b.title===payload.title.trim()
      &&b.author===payload.author.trim()&&b.source===payload.source.trim()&&b.language===payload.language&&b.category===payload.category
      &&(payload.faculty?b.faculties.length===1&&b.faculties[0]===payload.faculty:b.faculties.length===0));
    case "remove":return visible(before,id)&&!visible(after,id);
    case "restore":return after.manager===true&&before.archive?.some(b=>b.id===id)===true
      &&after.archive?.some(b=>b.id===id)===false&&visible(after,id);
    default:return false;
  }
}
