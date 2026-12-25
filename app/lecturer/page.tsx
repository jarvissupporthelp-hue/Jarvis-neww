
import {UiText} from "@/app/components/interface-language";
import Link from "next/link";
import { LecturerWorkspace } from "./workspace";

export default function LecturerPage() {
  return (
    <main className="jarvis-teaching-page space-y-4">
      <Link href="/account" className="font-semibold underline"><UiText value="Back to account"/></Link>
      <LecturerWorkspace />
    </main>
  );
}
