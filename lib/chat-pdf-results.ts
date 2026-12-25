type Passage = { title: string; page: number; excerpt: string };
type PdfAnswer = { passages: Passage[]; unavailable: number };

/** Only parse the exact server PDF-search format; otherwise keep the original answer. */
export function readPdfSearchAnswer(text: string): PdfAnswer | null {
  const [heading,...sections] = text.replace(/\r\n/g,"\n").split("\n\n");
  if (heading !== "Quoted passages from your course PDFs." && heading !== "No matching passages in your searchable course PDFs.") return null;
  const passages: Passage[] = [];
  let unavailable=0;
  for (const [index,section] of sections.entries()) {
    const warning=/^JARVIS couldn’t search (\d+) course PDF\(s\) that haven’t been indexed\. You can still open them in Course resources\.$/.exec(section);
    if(warning && index===sections.length-1) {
      unavailable=Number(warning[1]);
      if(!Number.isSafeInteger(unavailable)||unavailable<1)return null;
      continue;
    }
    const match=/^([^\n]+) - Page ([1-9]\d*)\n“([\s\S]+)”$/.exec(section);
    if(!match || !match[1].trim())return null;
    const page=Number(match[2]);
    if(!Number.isSafeInteger(page))return null;
    passages.push({title:match[1],page,excerpt:match[3]});
  }
  if ((heading==="Quoted passages from your course PDFs.") !== (passages.length>0))return null;
  return {passages,unavailable};
}
