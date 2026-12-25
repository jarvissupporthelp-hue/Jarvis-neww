export const DEFAULT_CHAT_TITLE = "New conversation";
const maxTitleLength = 64;
const maxWords = 9;

// Titles remain short plain text. Do not put links, email addresses, long
// credential-like strings, or control characters into a conversation sidebar.
function safeText(value: string) {
  return value.replace(/[\p{Cc}\p{Cf}\u00b7]/gu, " ")
    .replace(/https?:\/\/\S+|www\.\S+|\b[\w.+-]+@[\w.-]+\.[\w.-]+\b/giu," ")
    .replace(/\b(?:sk-|Bearer\s+|ghp_|gho_|eyJ)[A-Za-z0-9_.-]{8,}\b/gu," ")
    .replace(/\b[A-Za-z0-9_-]{28,}\b/gu," ")
    .replace(/\b(?:password|passcode|api[_ -]?key|secret|token)\s*(?:[:=]|is\b)\s*\S+/giu," ")
    .replace(/<[^>]*>|[`*~]/gu," ")
    .replace(/(?:^|\s)#{1,6}(?=\s)/gu," ")
    .replace(/\s+/gu," ").trim()
    .replace(/^[\s"'“”‘’«»[(]+|[\s"'“”‘’«»\])?!.,:;]+$/gu,"");
}

function shorten(value: string) {
  let text=safeText(value);
  const words=text.split(" ");
  if(words.length>maxWords)text=words.slice(0,maxWords).join(" ");
  const points=Array.from(text);
  if(points.length>maxTitleLength){
    const cut=points.slice(0,maxTitleLength).join("");
    text=cut.includes(" ")&&cut.lastIndexOf(" ")>maxTitleLength/2?cut.slice(0,cut.lastIndexOf(" ")):cut;
    text=text.replace(/[\s,;:!?./-]+$/u,"");
  }
  if(!text||!/[\p{L}\p{N}]/u.test(text))return "";
  const [first,...rest]=Array.from(text);
  return Array.from(first.toLocaleUpperCase()+rest.join("")).slice(0,maxTitleLength).join("");
}

const greetings=/^(?:(?:hi|hello|hey|good morning|good evening|bonjour|salut|bonsoir|привет|здравствуйте|добрый день|բարև|բարեւ)(?=$|[\s,!.?:;։-])[\s,!.?:;։-]*)+/iu;
const filler = [
  /^(?:(?:can|could|would|will) you(?: please)?\s+|please\s+|i (?:want|need|would like) (?:you )?to\s+|help me (?:to\s+)?)/iu,
  /^(?:explain (?:to me )?|tell me about |teach me(?: about)? |show me(?: how to)? |give me (?:an? )?(?:example|explanation|summary) (?:of|about) |what (?:is|are) |how (?:does|do) |how to |define |summari[sz]e |compare |solve |study(?: for)? |prepare(?: me)? for |review )/iu,
  /^(?:pouvez-vous |peux-tu |pourrais-tu |s'il vous plaît |s’il te plaît |explique[\s-]*(?:moi|nous)?\s*|qu['’]est-ce que |c['’]est quoi |aide-moi (?:à |avec )?|comment |donne-moi (?:un exemple de )?)/iu,
  /^(?:пожалуйста\s*[, ]*|можешь\s+|не мог бы ты\s+|объясни\s+(?:мне\s+)?|что такое\s+|как работает\s+|расскажи (?:мне )?о\s+|помоги\s+(?:мне\s+)?)/iu,
  /^(?:խնդրում եմ\s*[, ]*|կարո՞ղ ես\s+|կարող ես\s+|բացատրի(?:ր)?\s+(?:ինձ\s+)?|պատմիր\s+(?:ինձ\s+)?|ի՞նչ է\s+|ինչ է\s+|օգնիր\s+(?:ինձ\s+)?)/iu,
  /^(?:the|a|an|my|your)\s+/iu,
];
function genericTitle(prompt:string) {
  if(/\p{Script=Armenian}/u.test(prompt))return "Ուսումնական հարց";
  if(/\p{Script=Cyrillic}/u.test(prompt))return "Учебный вопрос";
  if(/\b(?:bonjour|salut|explique|comment|pourquoi|français|cours|théorie)\b/iu.test(prompt))return "Question d’étude";
  return "Study question";
}

export function fallbackConversationTitle(prompt:string) {
  // Prefer the first meaningful sentence or line after greetings/filler, not
  // the whole prompt. The same fallback works for PDF search without AI quota.
  const original=safeText(prompt);
  let text=original.replace(greetings,"").trim();
  for(let i=0;i<4;i++){
    const before=text;
    for(const regex of filler)text=text.replace(regex,"").trim();
    if(text===before)break;
  }
  if(!text)text=original;
  const sentence=text.split(/[!?։。]\s*|\.\s+(?=\p{Lu})/u)[0].trim();
  const title=shorten(sentence || text);
  return !title||title.toLowerCase()===DEFAULT_CHAT_TITLE.toLowerCase()?genericTitle(prompt):title;
}

const titleNoise=new Set("the a an of and or to for me my you your can could please explain how what is are de du des le la les un une et pour moi ce que est что как и в на мне это такое ինձ ինչ է եւ և ու".split(" "));
function terms(value:string) {
  const tokens=safeText(value).normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
  return tokens.filter(word=>!titleNoise.has(word));
}

/** Accept a model title only if it is short and connected to the first prompt. */
export function chooseConversationTitle(prompt:string, proposed?: unknown) {
  const fallback=fallbackConversationTitle(prompt);
  if(typeof proposed!=="string"||!proposed.trim()||/[\r\n<>]/u.test(proposed)||Array.from(proposed).length>100)return fallback;
  const title=shorten(proposed);
  if(!title||title.toLowerCase()===DEFAULT_CHAT_TITLE.toLowerCase())return fallback;
  const a=terms(prompt),b=terms(title);
  // Exact or stem overlap prevents a model's unrelated context from becoming
  // a title. Short technical terms/numerals (OSI, C, 1) may match exactly.
  const related=b.some(word=>a.some(other=>word===other||(word.length>=4&&other.length>=4&&(word.startsWith(other)||other.startsWith(word)))));
  return related?title:fallback;
}

export const TITLE_INSTRUCTION = "For this first question only, prepend one line <jarvis-title>Concise topic</jarvis-title>, then your normal answer on the next line. Generate a meaningful 2-7 word title in the question's language, based solely on the student's first question. Avoid greetings, full questions, names, contact details, secrets, URLs, and context not mentioned in the question. Do not repeat the title in the answer.";

/** Title metadata is reserved, never student-visible answer content.
 * Some providers misspell the tag (e.g. jarviss-title), use Markdown
 * wrapping or HTML escaping, or put it on the same line as the answer.
 * Strip the entire metadata block, not merely the opening/closing tags.
 */
export function separateConversationTitle(raw:string):{answer:string;proposedTitle?:string} {
  const name = "jarvis{1,4}[-_:\\s]+title";
  // Decode only our reserved tag, not arbitrary HTML in a study answer.
  let text=raw.trim().replace(new RegExp("&lt;(\\s*\\/?\\s*"+name+"\\s*)&gt;","giu"),"<$1>");
  const opening = "<\\s*"+name+"\\s*>";
  const closing = "<\\s*/\\s*"+name+"\\s*>";
  const complete = new RegExp("(\\*\\*|`{1,3})?"+opening+"([^<>]*)"+closing+"(?:\\1)?","giu");
  let proposedTitle:string|undefined;
  text=text.replace(complete,(_,_wrapper:string|undefined,title:string)=>{
    if(proposedTitle===undefined&&title.trim())proposedTitle=title.trim();
    return "";
  }).trim();
  // If the provider omitted the closing tag on the very first line, that
  // line is metadata. Keep the answer beneath it; do not guess where a
  // malformed same-line title ends.
  const malformedStart = new RegExp("^(?:\\*\\*|`{1,3})?"+opening,"iu");
  if(malformedStart.test(text)){
    const lineBreak=text.indexOf("\n");
    text=lineBreak<0?"":text.slice(lineBreak+1).trim();
  }
  // Unpaired reserved tags elsewhere must never appear in a visible answer.
  text=text.replace(new RegExp(opening+"|"+closing,"giu"),"").trim();
  return proposedTitle===undefined?{answer:text}:{answer:text,proposedTitle};
}
