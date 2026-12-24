// Minimal stand-in for Supabase Auth and PostgREST, used only by the role-matrix test.
// Tokens map to identities; the memberships endpoint answers like the real table would.
import { createServer } from "node:http";

export const identities = {
  "bad-study-list-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "bad-study-rpc-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "bad-study-write-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "saved-study-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "missing-study-student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "student-token": { id: "10000000-0000-4000-8000-000000000001", role: "student", active: true },
  "other-student-token": { id: "10000000-0000-4000-8000-000000000006", role: "student", active: true },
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
    if (url.pathname === "/rest/v1/profiles") return send(200, (request.headers.accept ?? "").includes("pgrst.object") ? { display_name: "Role Test" } : [{ display_name: "Role Test" }]);
    if (url.pathname === "/rest/v1/course_assignments" && token === "deadline-failure-student-token")
      return send(200, [{ id: "partial-deadline", offering: null }]);
    if (url.pathname === "/rest/v1/study_sessions") {
      if (token === "bad-study-list-student-token") return send(200, [{ starts_at: null }]);
      if (token === "saved-study-student-token") return send(200, [{
        id: "20000000-0000-4000-8000-000000000002", topic_position: 1, title: "Routing",
        session_date: "2026-12-24", starts_at: "18:00:00", ends_at: "18:45:00",
        completed_at: null, confidence_after: null,
      }]);
      return send(200, []);
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const rpc = url.pathname.split("/").at(-1);
      let raw = "";
      for await (const chunk of request) raw += chunk;
      let payload;
      try { payload = raw ? JSON.parse(raw) : {}; } catch { return send(400, {code:"22023",message:"invalid"}); }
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
      if (["admin_workspace","manage_membership","timetable"].includes(rpc))
        return send(200, {id:"20000000-0000-4000-8000-000000000001"});
      return send(200, null);
    }
    return send(200, []);
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}
