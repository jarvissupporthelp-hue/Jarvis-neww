
import Link from "next/link";
import {UiText} from "@/app/components/interface-language";
import { LecturerWorkspace } from "../workspace";

export default async function LecturerCoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="jarvis-teaching-page space-y-4">
      <Link href="/lecturer" className="font-semibold underline"><UiText value="Back to lecturer workspace"/></Link>
      <LecturerWorkspace key={id} offeringId={id} />
    </main>
  );
}
