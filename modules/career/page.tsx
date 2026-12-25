import {UiText} from "@/app/components/interface-language";
import Link from "next/link";
import { CareerWorkspace } from "./workspace";

export function CareerPage({ initialJob }: { initialJob?: string }) {
  return <main className="jarvis-professional-workspace mx-auto space-y-5 px-4 pb-16 pt-6 sm:px-6">
    <header className="jarvis-console-header">
      <div>
        <p className="jarvis-console-breadcrumb"><Link href="/account"><UiText value="Back to dashboard"/></Link><span aria-hidden="true">/</span><UiText value="Career"/></p>
        <h1><UiText value="Career"/></h1>
        <p><UiText value="Explore sample opportunities, prepare your CV and document your skills."/></p>
      </div>
    </header>
    <CareerWorkspace initialJob={initialJob} />
  </main>;
}
