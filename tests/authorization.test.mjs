import assert from "node:assert/strict";
import test from "node:test";
import { authorize } from "../lib/authorization.ts";

const userId = "00000000-0000-4000-8000-000000000001";
const request = new Request("https://example.test/api/chat", {
  headers: { authorization: "Bearer test-token" },
});

async function withIdentity(role, status, run, profile = { display_name: "Demo Name" }) {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const calls = [];
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-key";
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith("/auth/v1/user")) return Response.json({ id: userId });
    if (String(url).includes("/rest/v1/memberships")) {
      const includeProfile = new URL(url).searchParams.get("select")?.includes("profile:profiles!memberships_user_id_fkey(display_name)");
      return Response.json(status === "active" ? [{ role, ...(includeProfile ? { profile } : {}) }] : []);
    }
    throw new Error("Unexpected endpoint");
  };
  try { await run(calls); } finally {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalKey;
  }
}

test("student token cannot enter lecturer-only route and lecturer token cannot enter student-only route", async () => {
  await withIdentity("student", "active", async (calls) => {
    assert.deepEqual(await authorize(request, ["lecturer"]), { ok: false, status: 403 });
    assert.deepEqual(await authorize(request, ["student"]), { ok: true, role: "student", userId });
    assert.ok(calls.every(({ options }) => options.headers.authorization === "Bearer test-token"));
  });
  await withIdentity("lecturer", "active", async () => {
    assert.deepEqual(await authorize(request, ["student"]), { ok: false, status: 403 });
    assert.deepEqual(await authorize(request, ["lecturer"]), { ok: true, role: "lecturer", userId });
  });
});

test("inactive membership and missing token are denied", async () => {
  await withIdentity("student", "inactive", async () => {
    assert.deepEqual(await authorize(request, ["student"]), { ok: false, status: 403 });
  });
  assert.deepEqual(await authorize(new Request("https://example.test/api/chat"), ["student"]), { ok: false, status: 401 });
});

test("an active administrator needs a Supabase-validated AAL2 session", async () => {
  await withIdentity("admin", "active", async () => {
    for (const aal of ["aal1", "aal2"]) {
      const payload = Buffer.from(JSON.stringify({ aal })).toString("base64url");
      const candidate = new Request("https://example.test/api/admin", {
        headers: { authorization: "Bearer mock." + payload + ".test" },
      });
      const result = await authorize(candidate, ["admin"]);
      assert.equal(result.ok, aal === "aal2");
      if (!result.ok) assert.equal(result.mfaRequired, true);
    }
  });
});

test("identity lookup validates token and retrieves display name in two requests", async () => {
  await withIdentity("student", "active", async (calls) => {
    assert.deepEqual(await authorize(request, ["student"], { includeDisplayName: true }), {
      ok: true, role: "student", userId, displayName: "Demo Name",
    });
    assert.equal(calls.length, 2);
    assert.equal(new URL(calls[1].url).searchParams.get("select"), "role,profile:profiles!memberships_user_id_fkey(display_name)");
    assert.equal(new URL(calls[1].url).searchParams.get("user_id"), "eq." + userId);
    assert.equal(new URL(calls[1].url).searchParams.get("status"), "eq.active");
    assert.ok(calls.every(({options}) => options.cache === "no-store"));
    calls.length = 0;
    assert.deepEqual(await authorize(request, ["student"]), { ok: true, role: "student", userId });
    assert.equal(new URL(calls[1].url).searchParams.get("select"), "role");
  });
});

test("embedded profiles cannot bypass membership or MFA checks", async () => {
  await withIdentity("student", "inactive", async () => {
    assert.deepEqual(await authorize(request, ["student"], {includeDisplayName:true}), {ok:false,status:403});
  });
  await withIdentity("admin", "active", async () => {
    assert.deepEqual(await authorize(request, ["admin"], {includeDisplayName:true}), {ok:false,status:403,mfaRequired:true});
  });
  await withIdentity("student", "active", async () => {
    const result = await authorize(request, ["student"], {includeDisplayName:true});
    assert.deepEqual(result, {ok:true,role:"student",userId});
  }, null);
});
