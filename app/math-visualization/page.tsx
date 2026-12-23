import { redirect } from "next/navigation";
import { mathTopics } from "@/lib/math-visualizations";
import { isMathLocale } from "@/lib/locales";

export default async function LegacyMathVisualizationPage({ searchParams }: PageProps<"/math-visualization">) {
  const query = await searchParams;
  const language = isMathLocale(query.lang) ? query.lang : "hy";
  const topic = mathTopics.find((entry) => entry.id === query.module);
  redirect("/chat/math-visualization?lang=" + language + (topic ? "&module=" + topic.id : ""));
}
