// Minimal stand-in for Supabase Auth and PostgREST, used only by the role-matrix test.
// Tokens map to identities; the memberships endpoint answers like the real table would.
import { createServer } from "node:http";

export const identities = {
  "mock.eyJhYWwiOiJhYWwyIn0.wrong-admin-ack": { id:"10000000-0000-4000-8000-000000000003",role:"admin",active:true },
  "bad-chat-preferences-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "bad-arena-student-token": { id: "10000000-0000-4000-8000-000000000007", role: "student", active: true },
  "bad-resource-lecturer-token": { id: "10000000-0000-4000-8000-000000000002", role: "lecturer", active: true },
  "bad-resource-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "bad-quiz-courses-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "bad-study-progress-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "bad-study-list-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "bad-study-rpc-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "bad-study-write-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "saved-study-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "missing-study-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "other-student-token": { id: "10000000-0000-4000-8000-000000000006", role: "student", active: true },
  "portal-bad-assignment-lecturer-token": { id: "10000000-0000-4000-8000-000000000002", role: "lecturer", active: true },
  "bad-payload-lecturer-token": { id: "10000000-0000-4000-8000-000000000002", role: "lecturer", active: true },
  "missing-course-lecturer-token": { id: "10000000-0000-4000-8000-000000000002", role: "lecturer", active: true },
  "new-profile-lecturer-token": { id: "10000000-0000-4000-8000-000000000002", role: "lecturer", active: true },
  "lecturer-token": { id: "10000000-0000-4000-8000-000000000002", role: "lecturer", active: true },
  "mock.eyJhYWwiOiJhYWwyIn0.test": { id: "10000000-0000-4000-8000-000000000003", role: "admin", active: true },
  "bad-workspace-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "deadline-failure-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "slow-workspace-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "mock.eyJhYWwiOiJhYWwyIn0.bad-workspace": { id: "10000000-0000-4000-8000-000000000003", role: "admin", active: true },
  "pending-token": { id: "10000000-0000-4000-8000-000000000005", role: "student", active: false },
  "disabled-token": { id: "10000000-0000-4000-8000-000000000004", role: "student", active: false },
};

export function startMockSupabase(port, { demoPassword } = {}) {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://mock");
    const token = (request.headers.authorization ?? "").replace(/^Bearer /i, "");
    const identity = identities[token];
    const send = (status, body) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password" && demoPassword) {
      let body = "";
      for await (const chunk of request) body += chunk;
      let input;
      try { input = JSON.parse(body); } catch { return send(400, { message: "invalid JSON" }); }
      const fixtures = {
        "jarvis-student@example.com": "student-token",
        "jarvis-staff@example.com": "lecturer-token",
        "jarvis-admin@example.com": "mock.eyJhYWwiOiJhYWwyIn0.test",
      };
      const accessToken = Object.hasOwn(fixtures, input?.email) ? fixtures[input.email] : undefined;
      if (!accessToken || input.password !== demoPassword) return send(400, { message: "invalid fixture credentials" });
      return send(200, {
        access_token: accessToken, refresh_token: "fixture-refresh", expires_in: 3600,
        token_type: "bearer", user: { id: identities[accessToken].id, email: input.email },
      });
    }
    if (url.pathname === "/auth/v1/user") return identity ? send(200, { id: identity.id }) : send(401, { message: "invalid JWT" });
    if (url.pathname === "/rest/v1/memberships") {
      const wanted = url.searchParams.get("user_id")?.replace(/^eq\./, "");
      const match = Object.values(identities).find((item) => item.id === wanted && item.active);
      const includeProfile = url.searchParams.get("select")?.includes("profile:profiles!memberships_user_id_fkey(display_name)");
      return send(200, match && identity?.id === wanted ? [{ role: match.role,
        ...(includeProfile ? { profile: { display_name: "Role Test" } } : {}) }] : []);
    }
    if (url.pathname === "/rest/v1/arena_ranked_runs" && token === "role-test-secret") {
      const id = url.searchParams.get("id")?.replace(/^eq\./, "");
      if (id?.endsWith("0003")) return send(200, []);
      return send(200, [{ game_slug: "binary-hex-bridge", difficulty: "Beginner", finished_at: id?.endsWith("0004") ? "invalid" : null }]);
    }
    if (url.pathname === "/rest/v1/student_ai_preferences") {
      const fixture = { learning_preferences:"examples",current_goal:"exam",topics_to_practice:"routing",preferred_color:"green",interest:"networks" };
      const bad = token === "bad-chat-preferences-token";
      if (request.method === "POST") {
        let raw = "";
        for await (const chunk of request) raw += chunk;
        const values = JSON.parse(raw)[0];
        return send(200, bad ? fixture : { ...fixture, ...values });
      }
      if (request.method === "DELETE") return send(200, []);
      return send(200, bad ? [{}] : token === "other-student-token" ? [] : [fixture]);
    }
    if (url.pathname === "/rest/v1/profiles") return send(200, (request.headers.accept ?? "").includes("pgrst.object") ? { display_name: "Role Test" } : [{ display_name: "Role Test" }]);
    if (url.pathname === "/rest/v1/course_assignments" && token === "deadline-failure-student-token")
      return send(200, [{ id: "partial-deadline", offering: null }]);
    if (url.pathname === "/rest/v1/course_offerings" && token === "bad-resource-student-token") {
      return send(200, [{id:"20000000-0000-4000-8000-000000000001",course:null}]);
    }
    if (url.pathname === "/rest/v1/course_resources") {
      return send(200, token === "bad-resource-lecturer-token" ? [null] : []);
    }
    if (identity?.role === "lecturer") {
      const malformed = token === "bad-payload-lecturer-token";
      const missing = token === "missing-course-lecturer-token";
      const offeringId = "20000000-0000-4000-8000-000000000001";
      const offering = { id:offeringId, course:{name:"Networks",code:"NET"}, group:{name:"IMA"}, semester:{name:"Semester 1"} };
      const profile = {offering_id:offeringId, professor_name:"Fixture Lecturer", course_plan:"Plan", teaching_style:"", explanation_preferences:"", assessment_style:"",course_rules:""};
      const note = {id:offeringId, title:"Note",content:"Fixture",updated_at:"2026-12-24T09:00:00Z"};
      const file = {id:offeringId,title:"PDF",filename:"fixture.pdf",created_at:"2026-12-24T09:00:00Z"};
      const object = (request.headers.accept ?? "").includes("pgrst.object");
      if (url.pathname === "/rest/v1/course_offerings")
        return send(200, missing ? [] : malformed ? [{id:offeringId,course:null}] : [offering]);
      if (url.pathname === "/rest/v1/course_assignments")
        return send(200, malformed ? null : token === "portal-bad-assignment-lecturer-token" ? [{id:offeringId,offering_id:offeringId,due_at:null}] : [{id:offeringId,offering_id:offeringId,title:"Exercise",brief:"Solve", due_on:"2026-12-29",due_at:"23:59:00"}]);
      if (url.pathname === "/rest/v1/lecturer_assignments")
        return send(200, missing ? [] : [{lecturer_id:identity.id}]);
      if (url.pathname === "/rest/v1/professor_ai_profiles") {
        if (request.method === "POST") return send(200, malformed ? null : object ? profile : [profile]);
        return send(200, token === "new-profile-lecturer-token" ? [] : malformed ? [{offering_id:offeringId}] : [profile]);
      }
      if (url.pathname === "/rest/v1/lecturer_ai_notes") {
        if (request.method === "DELETE") return send(200, malformed ? [{id:"invalid"}] : missing ? [] : [{id:offeringId}]);
        if (request.method === "POST") return send(200, malformed ? null : object ? note : [note]);
        return send(200, malformed ? null : [note]);
      }
      if (url.pathname === "/rest/v1/lecturer_private_files") return send(200, malformed ? [{}] : [file]);
    }
    if (url.pathname === "/rest/v1/study_sessions") {
      if (token === "bad-study-list-student-token") return send(200, [{ starts_at: null }]);
      if (["saved-study-student-token","bad-study-progress-student-token"].includes(token)) return send(200, [{
        id: "20000000-0000-4000-8000-000000000002", topic_position: 1, title: "Routing",
        session_date: "2026-12-24", starts_at: "18:00:00", ends_at: "18:45:00",
        completed_at: token === "bad-study-progress-student-token" ? "not a timestamp" : null, confidence_after: null,
      }]);
      return send(200, []);
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const rpc = url.pathname.split("/").at(-1);
      let raw = "";
      for await (const chunk of request) raw += chunk;
      let payload;
      try { payload = raw ? JSON.parse(raw) : {}; } catch { return send(400, {code:"22023",message:"invalid"}); }
      if (token === "role-test-secret" && rpc === "arena_rankings") return send(200, payload.p_user?.endsWith("0007") ? {totalXp:80,leaders:[null]} : {totalXp:80,leaders:[{rank:1,alias:"Scholar ABCDEF0123",mine:payload.p_user?.endsWith("0001"),xp:80}]});
      if (token === "role-test-secret" && rpc === "arena_start_ranked_run") return send(200, payload.p_user?.endsWith("0007") ? 7 : "20000000-0000-4000-8000-000000000001");
      if (token === "role-test-secret" && rpc === "arena_finish_ranked_run") return send(200, payload.p_run?.endsWith("0002") ? {score:1000,xp:null} : {score:1000,xp:80});
      if (rpc === "get_chat_token_usage") return send(200, token === "bad-chat-preferences-token" ? {limit:0,remaining:51} : {
        limit:250000,used:30,remaining:249970,inputTokens:10,outputTokens:20,estimatedTokens:0,pendingTokens:0,unclassifiedTokens:0,resetsAt:"2026-12-26T00:00:00Z",weekly:{limit:1000000,used:330,remaining:999670,inputTokens:110,outputTokens:220,estimatedTokens:0,pendingTokens:0,unclassifiedTokens:0,resetsAt:"2026-12-28T00:00:00Z"}});
      if (rpc === "publish_course_pdf") return send(200, token === "bad-resource-lecturer-token" ? null : payload.p_id);
      if (rpc === "read_course_pdf") return send(200, token.startsWith("bad-resource-") ? "corrupted" : Buffer.from("%PDF-1.5\nfixture\n%%EOF\n").toString("base64"));
      if (rpc === "save_course_pdf_index") return send(200, token === "bad-resource-lecturer-token" ? null : "unsearchable");
      if (rpc === "publish_course_assignment") return send(200, token === "bad-payload-lecturer-token" ? null : {
        id:payload.p_id,offering_id:payload.p_offering_id,title:payload.p_title,brief:payload.p_brief,due_on:payload.p_due_on,due_at:payload.p_due_at+":00"});
      if (rpc === "publish_private_lecturer_pdf") return send(200, token === "bad-payload-lecturer-token" ? null : payload.p_id);
      if (rpc === "read_private_lecturer_pdf") return send(200, token === "missing-course-lecturer-token" ? null :
        token === "bad-payload-lecturer-token" ? "invalid content" : Buffer.from("%PDF-1.5\nfixture\n%%EOF\n").toString("base64"));
      if (token.includes("bad-workspace")) return send(200, null);
      if (["study_schedule_inputs","study_rebalance_inputs"].includes(rpc)) {
        if (token === "bad-study-rpc-student-token") return send(200, {topics:null});
        if (token === "missing-study-student-token") return send(200, null);
        return send(200, {today:"2026-12-24",currentTime:"16:20:00.123456",examDate:"2026-12-29",
          minutes:45,start:"17:00:00",end:"20:00:00",studyDays:[1,4],topics:[{position:1,name:"Routing",confidence:2}],busy:[],
          ...(rpc === "study_rebalance_inputs" ? {saved:[{id:"20000000-0000-4000-8000-000000000002",topicPosition:1,title:"Routing",
            date:"2026-12-24",start:"18:00:00",end:"18:45:00",movable:true}]} : {})});
      }
      if (["confirm_study_schedule","apply_study_rebalance"].includes(rpc))
        return send(200, token === "bad-study-write-student-token" ? null : 1);
      if (rpc === "pending_account_invitations") return send(200, []);
      if (rpc === "student_dashboard") {
        if (token === "bad-quiz-courses-student-token") return send(200, { courses: [null] });
        const result = {name:"Fixture Student",date:"2026-12-24",today:[],next:null,courses:[],studyProgress:[]};
        if (token === "slow-workspace-student-token") {
          // Deliberately slower than the workspace client's existing five-second deadline.
          const timer = setTimeout(() => send(200, result), 7000);
          response.once("close", () => clearTimeout(timer));
          return;
        }
        return send(200, result);
      }
      if (rpc === "admin_workspace" && payload.p_action === "list")
        return send(200, {users:[],groups:[],programs:[],semesters:[],courses:[],offerings:[],assignments:[],audit:[]});
      if (rpc === "timetable" && payload.p_action === "list") return send(200, []);
      if (["admin_workspace","manage_membership","timetable"].includes(rpc) && token.endsWith("wrong-admin-ack")) return send(200,{id:"20000000-0000-4000-8000-000000000099"});
      if (["admin_workspace","manage_membership","timetable"].includes(rpc))
        return send(200, {id:"20000000-0000-4000-8000-000000000001"});
      return send(200, null);
    }
    return send(200, []);
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}
