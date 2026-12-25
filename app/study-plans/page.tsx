import {UiText} from "@/app/components/interface-language";
import Link from "next/link";
import { StudyPlanWorkspace } from "./workspace";

export default function StudyPlansPage() {
  return (
    <main className="jarvis-professional-workspace mx-auto space-y-5 px-4 py-6 sm:px-6">
      <header className="jarvis-console-header">
        <div>
          <p className="jarvis-console-breadcrumb"><Link href="/account"><UiText value="Back to dashboard"/></Link><span aria-hidden="true">/</span><UiText value="Study Plans"/></p>
          <h1><UiText value="Study Plans"/></h1>
          <p><UiText value="Plan your exam preparation, track your scheduled sessions and review your progress."/></p>
        </div>
        <div className="jarvis-console-header-actions"><Link className="ui-action-secondary" href="/account/calendar"><UiText value="Open calendar"/></Link><a className="ui-action-secondary" href="#saved-plans"><UiText value="Saved study plans"/></a></div>
      </header>
      <StudyPlanWorkspace />
    </main>
  );
}
