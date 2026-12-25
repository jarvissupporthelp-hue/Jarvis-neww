import {UiText} from "@/app/components/interface-language";
import { redirect } from "next/navigation";
import Link from "next/link";
import { CampusWorkspace } from "@/modules/campus/workspace";

export default async function CampusPage({ searchParams }: PageProps<"/campus">) {
  const { tab, lang } = await searchParams;
  const language=typeof lang==="string"&&["hy","en","fr","ru"].includes(lang)?`?lang=${lang}`:"";
  if(tab==="library")redirect("/library/digital"+(language||"?lang=hy"));
  return <main className="jarvis-campus-page space-y-5">
    <header className="jarvis-console-header"><div><p className="jarvis-console-breadcrumb"><Link href={`/${language}`}><UiText value="JARVIS home"/></Link><span aria-hidden="true">/</span><UiText value="Campus Resources"/></p><h1><UiText value="Campus Resources"/></h1><p><UiText value="Explore campus rooms, request academic meetings and access library services."/></p></div><Link href={`/library/digital${language}`} className="ui-action-secondary"><UiText value="Library"/> →</Link></header>
    <CampusWorkspace />
  </main>;
}
