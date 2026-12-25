import { parseJsonRequest } from "@/lib/api-json";
import { directoryAnswer } from "@/lib/directory-answer";
import { studySearchQuery } from "@/lib/study-follow-up";
import { studentIdentity, colorMemory, profileUpdate } from "@/lib/student-profile";
import { authorize } from "@/lib/authorization";
import { askStudyAI, buildStudyAIRequest, conservativeInputTokens, providerFailureMessage, resolveProviderAccess } from "@/lib/study-ai";
import { createStudyClient, examDateClarification, loadStudyContext } from "@/lib/study-context";
import { courseSearchTerms, formatCoursePdfSearch, type CoursePdfSearchResult } from "@/lib/course-pdf-search";
import { getCourseProfessorGuides } from "@/lib/professor-guides";
import { searchChroma } from "@/lib/chroma-retrieval";
import { assignmentDeadlines, type AssignmentDeadline } from "@/lib/course-assignments";
import { offeringIdPattern } from "@/modules/academics/portal-types";
import { confirmedThread, confirmedTurn, matchingConversationId, type Thread } from "@/lib/chat-conversation-payloads";
import { chooseConversationTitle, DEFAULT_CHAT_TITLE } from "@/lib/chat-title";
import { MAX_STUDY_PROMPT } from "@/lib/study-chat-limits";
import { readChatUsage } from "@/lib/chat-preference-payloads";
import { createTokenQuotaClient, settleTokenQuota } from "@/lib/chat-token-quota";

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function findPassages(client: NonNullable<ReturnType<typeof createStudyClient>>, prompt: string, offeringId?: string): Promise<CoursePdfSearchResult | null> {
  const semantic = await searchChroma(client, prompt, offeringId).catch(() => null);
  if (semantic?.length) return { matches: semantic, unavailable: 0 };
  const terms = courseSearchTerms(prompt);
  if (!terms.length) return { matches: [], unavailable: 0 };
  const { data, error } = await client.rpc("search_course_pdf_pages", offeringId ? { p_terms: terms, p_offering: offeringId } : { p_terms: terms });
  return error || !data ? null : data as CoursePdfSearchResult;
}

// Naming is best-effort metadata; never make a successfully answered question
// appear failed because a title write was slow or another tab renamed it.
// The existing RLS and owner predicate apply, and compare-and-set preserves
// any non-default manual name. Check the earliest saved turn so old chats
// called "New conversation" are never renamed from a later prompt.
async function nameFirstConversation(client:NonNullable<ReturnType<typeof createStudyClient>>, input:{
  conversationId:string; userId:string; currentTitle:unknown; prompt:string; turnId?:string; proposedTitle?:string;
}):Promise<Thread|undefined> {
  if(input.currentTitle!==DEFAULT_CHAT_TITLE)return undefined;
  try{
    const signal=AbortSignal.timeout(3500);
    const first=await client.from("study_turns").select("id").eq("conversation_id",input.conversationId)
      .order("created_at").order("id").limit(1).abortSignal(signal);
    if(first.error||!Array.isArray(first.data))return undefined;
    if(input.turnId ? !matchingConversationId(first.data[0]?.id,input.turnId) : first.data.length!==0)return undefined;
    const title=chooseConversationTitle(input.prompt,input.proposedTitle);
    const updated=await client.from("study_conversations").update({title}).eq("id",input.conversationId)
      .eq("student_id",input.userId).eq("title",DEFAULT_CHAT_TITLE).select("id,title").abortSignal(signal).maybeSingle();
    return updated.error?undefined:confirmedThread(updated.data,title,input.conversationId,[])??undefined;
  }catch{return undefined;}
}

export const maxDuration = 60; // allow the AI provider chain time to fail over

export async function POST(request: Request) {
  const caller = await authorize(request, ["student"]);
  if (!caller.ok) return reply({ error: "Active student access required." }, caller.status);

  const parsed = await parseJsonRequest(request, 32 * 1024);
  if (!parsed.ok) return parsed.response;
  const input = parsed.input;
  const prompt: string = typeof input?.prompt === "string" ? input.prompt.trim() : "";
  const offeringId = input?.offeringId;
  if (offeringId !== undefined && (typeof offeringId !== "string" || !offeringIdPattern.test(offeringId))) {
    return reply({ error: "Choose a valid course." }, 400);
  }
  const coursePdfSearch = input?.mode === "course-pdfs";
  const conversationId = typeof input?.conversationId === "string" ? input.conversationId : "";
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(conversationId)) {
    return reply({ error: "Choose a conversation first." }, 400);
  }
  if (!prompt || prompt.length > MAX_STUDY_PROMPT) {
    return reply({ error: "Enter a question within the character limit." }, 400);
  }

  const token = request.headers.get("authorization");
  const supabase = token && createStudyClient(token);
  if (!supabase) return reply({ error: "The study assistant is unavailable. Your draft is still here." }, 503);

  const thread = await supabase.from("study_conversations").select("id,title")
    .eq("id", conversationId).eq("student_id", caller.userId).maybeSingle();
  if (thread.error) return reply({ error: "Could not load the conversation. Your draft is still here." }, 503);
  if (!thread.data) return reply({ error: "Conversation not found." }, 404);

  let selectedCourse: { code: string; name: string } | undefined;
  if (offeringId) {
    const { data, error } = await supabase.from("course_offerings").select("course:courses!inner(code,name)")
      .eq("id", offeringId).maybeSingle<{ course: { code: string; name: string } }>();
    if (error) return reply({ error: "Could not verify course access. Your draft is still here." }, 503);
    if (!data) return reply({ error: "Course not found." }, 404);
    selectedCourse = data.course;
  }

  if (coursePdfSearch) {
    const passages = await findPassages(supabase, prompt, offeringId);
    if (!passages) return reply({ error: "Could not search course PDFs. Your draft is still here." }, 503);
    const answer = formatCoursePdfSearch(passages);
    const conversation = await nameFirstConversation(supabase,{conversationId,userId:caller.userId,currentTitle:thread.data.title,prompt});
    return reply({ turn: { id: crypto.randomUUID(), prompt, answer }, conversation });
  }

  const { context, forbidden } = await loadStudyContext(supabase);
  if (!context) {
    return reply({ error: "Could not load your study context. Your draft is still here." }, forbidden ? 403 : 503);
  }

  context.selectedCourse = selectedCourse;
  const deadlines = assignmentDeadlines(supabase).gte("due_on", context.from).lte("due_on", context.through);
  const profilesQuery = supabase.from("professor_ai_profiles")
    .select("professor_name,course_plan,teaching_style,explanation_preferences,assessment_style,course_rules,offering:course_offerings!inner(course:courses!inner(code,name))");
  const [profileResult, memoryResult, deadlineResult, enrollment] = await Promise.all([
    offeringId ? profilesQuery.eq("offering_id", offeringId) : profilesQuery,
    supabase.from("student_ai_preferences")
      .select("learning_preferences,current_goal,topics_to_practice,preferred_color,interest").eq("student_id", caller.userId).maybeSingle(),
    (offeringId ? deadlines.eq("offering_id", offeringId) : deadlines).limit(12).returns<AssignmentDeadline[]>(),
    supabase.from("memberships")
      .select("profile:profiles!memberships_user_id_fkey(display_name),group:student_groups(code,academic_year,program:programs(faculty:faculties(name)))")
      .eq("user_id", caller.userId).maybeSingle<{
        profile: { display_name: string } | null;
        group: { code: string; academic_year: number; program: { faculty: { name: string } | null } | null } | null;
      }>(),
  ]);
  if (deadlineResult.data && !deadlineResult.error) {
    context.officialDeadlinesAvailable = true;
    context.courseDeadlines = deadlineResult.data.map((item) => ({
      course: item.offering.course.name, title: item.title, date: item.due_on, time: item.due_at,
    }));
  }
  const profiles = profileResult.data;
  if (memoryResult.error) return reply({ error: "Could not load your study preferences. Your draft is still here." }, 503);
  if (memoryResult.data) context.studentMemory = {
    learningPreferences: memoryResult.data.learning_preferences,
    currentGoal: memoryResult.data.current_goal,
    topicsToPractice: memoryResult.data.topics_to_practice,
  };
  context.professorProfiles = getCourseProfessorGuides(selectedCourse ? [selectedCourse] : context.courses);
  if (profiles) {
    type ProfileRow = {
      professor_name: string; course_plan: string;
      teaching_style: string; explanation_preferences: string; assessment_style: string; course_rules: string;
      offering: { course: { code: string; name: string } | { code: string; name: string }[] } | { course: { code: string; name: string } | { code: string; name: string }[] }[];
    };
    const savedProfiles = (profiles as unknown as ProfileRow[]).map((row) => {
      const offering = Array.isArray(row.offering) ? row.offering[0] : row.offering;
      const course = Array.isArray(offering?.course) ? offering.course[0] : offering?.course;
      return {
        professorName: row.professor_name,
        course: course ? `${course.code}: ${course.name}` : "Course",
        coursePlan: row.course_plan,
        teachingStyle: row.teaching_style,
        explanationPreferences: row.explanation_preferences,
        assessmentStyle: row.assessment_style,
        courseRules: row.course_rules,
      };
    });
    for (const saved of savedProfiles) {
      const index = context.professorProfiles.findIndex((guide) => guide.course === saved.course);
      if (index >= 0) context.professorProfiles[index] = saved;
      else context.professorProfiles.push(saved);
    }
  }

  const savedMemory = memoryResult.data;
  const preferences: Record<string, string> = savedMemory ? {
    preferredColor: savedMemory.preferred_color, interest: savedMemory.interest,
    learningPreference: savedMemory.learning_preferences, currentGoal: savedMemory.current_goal,
  } : {};
  const update = profileUpdate(prompt);
  if (update) preferences[update.profile_field] = update.profile_value;
  const memory = colorMemory(prompt, preferences.preferredColor);
  const group = enrollment.data?.group;
  const inferred = studentIdentity(caller.email);
  context.studentProfile = {
    displayName: enrollment.data?.profile?.display_name,
    group: group?.code,
    academicYear: group?.academic_year,
    faculty: group?.program?.faculty?.name ?? inferred?.faculty,
    identity: inferred && { givenName: inferred.givenName, surname: inferred.surname },
    preferences,
  };
  let answer = memory.answer ?? examDateClarification(prompt, context) ?? directoryAnswer(prompt);
  let proposedTitle:string|undefined;
  if (!answer) {
    const provider = resolveProviderAccess(request);
    if ("error" in provider) return reply({ error: `${provider.error} Your draft is still here.` }, 503);

    // Unpaid PDF and deterministic answers bypass the model quota. For model
    // requests, check both windows before retrieval, then atomically reserve
    // the conservative request size before contacting any provider.
    const quota = createTokenQuotaClient();
    if (!quota) return reply({ error: "The study assistant is unavailable. Your draft is still here." }, 503);
    const [usage, history] = await Promise.all([
      supabase.rpc("get_chat_token_usage"),
      supabase.from("study_turns").select("prompt,answer")
        .eq("conversation_id", conversationId).order("created_at", { ascending: false })
        .order("id", { ascending: false }).limit(8),
    ]);
    if (usage.error?.code === "42501") return reply({ error: "Active student access required." }, 403);
    const snapshot = readChatUsage(usage.data);
    if (usage.error || !snapshot) return reply({ error: "The study assistant is unavailable. Your draft is still here." }, 503);
    const limitError = (period: "daily" | "weekly") => reply({ error: period === "daily"
      ? "This request exceeds your remaining daily token allowance. Try a shorter conversation or wait for the reset."
      : "This request exceeds your remaining weekly token allowance. Try a shorter conversation or wait for the reset." }, 429);
    if (!snapshot.weekly.remaining) return limitError("weekly");
    if (!snapshot.remaining) return limitError("daily");
    if (history.error) return reply({ error: "Could not load chat history. Your draft is still here." }, 503);

    const searchQuery = studySearchQuery(prompt, history.data);
    const passages = await findPassages(supabase, searchQuery, offeringId).catch(() => null);
    const requestTitle = thread.data.title === DEFAULT_CHAT_TITLE && history.data.length === 0;
    const prior = history.data.reverse();
    const prepared = buildStudyAIRequest(prompt, prior, context, passages?.matches ?? [], searchQuery, requestTitle);
    const reservation = conservativeInputTokens(prepared.messages) + prepared.maxTokens;
    if (reservation > snapshot.limit) return limitError("daily");
    const requestId = crypto.randomUUID();
    const { data: reserved, error: reserveError } = await quota.rpc("reserve_chat_tokens", {
      p_student: caller.userId, p_request: requestId, p_tokens: reservation,
    });
    if (reserveError?.code === "42501") return reply({ error: "Active student access required." }, 403);
    if (!reserveError && (reserved === "daily" || reserved === "weekly")) return limitError(reserved);
    if (reserveError || reserved !== "reserved") {
      // On an uncertain reservation no provider call was made. Safely release
      // only this server-generated ID if the write actually reached the DB.
      await settleTokenQuota(quota, caller.userId, requestId, null);
      return reply({ error: "The study assistant is unavailable. Your draft is still here." }, 503);
    }

    let generated: Awaited<ReturnType<typeof askStudyAI>>;
    try {
      generated = await askStudyAI(prompt, provider.credential, prior, context, passages?.matches ?? [], searchQuery, requestTitle, prepared);
    } catch {
      await settleTokenQuota(quota, caller.userId, requestId, null);
      return reply({ error: "The AI provider did not respond. Your draft is still here. Try again shortly." }, 502);
    }
    if (!generated || "errorStatus" in generated) {
      await settleTokenQuota(quota, caller.userId, requestId, null);
      if (generated) return reply({ error: `${providerFailureMessage(generated.errorStatus)} Your draft is still here.` }, 502);
      return reply({ error: "The AI provider did not respond. Your draft is still here. Try again shortly." }, 502);
    }

    // Record successful input/output usage, not a fixed number of messages.
    // If a provider omitted counts, a conservative estimate is marked as such.
    if (!await settleTokenQuota(quota, caller.userId, requestId, generated)) {
      return reply({ error: "Could not confirm AI usage. Your draft is still here." }, 503);
    }
    answer = generated.answer;
    proposedTitle = generated.proposedTitle;
  }

  const saved = await supabase.from("study_turns")
    .insert({ conversation_id: conversationId, prompt, answer, ...update })
    .select("id,prompt,answer").single();
  const turn = saved.error ? null : confirmedTurn(saved.data, prompt, [], answer);
  if (!turn) return reply({ error: "Could not confirm the saved reply. Your draft is still here." }, 503);
  const fields: Record<string, string> = { preferredColor: "preferred_color", interest: "interest", currentGoal: "current_goal", learningPreference: "learning_preferences" };
  const memoryPatch = update ? { [fields[update.profile_field]]: update.profile_value } : undefined;
  const conversation=await nameFirstConversation(supabase,{conversationId,userId:caller.userId,currentTitle:thread.data.title,prompt,turnId:turn.id,proposedTitle});
  return reply({ turn, memoryPatch, conversation });
}
