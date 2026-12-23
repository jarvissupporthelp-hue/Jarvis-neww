"use client";

import { useEffect, useState } from "react";
import { getAccessToken } from "@/lib/browser-supabase";
import { isIdentityRole, requestIdentity } from "@/lib/browser-identity";

export type SignedInState = { status: "checking" } | { status: "out" } | { status: "in"; role: "student" | "lecturer" | "admin" };

// Resolves the signed-in role from the server (the same check every API route uses).
// Sessions live in the browser, so this gates what is shown, while the APIs enforce real access.
export function useSignedInRole(): SignedInState {
  const [state, setState] = useState<SignedInState>({ status: "checking" });
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getAccessToken();
        if (!token) { if (active) setState({ status: "out" }); return; }
        const response = await requestIdentity(token);
        const role = response.body?.role;
        if (active) setState(response.ok && isIdentityRole(role) ? { status: "in", role } : { status: "out" });
      } catch {
        if (active) setState({ status: "out" });
      }
    })();
    return () => { active = false; };
  }, []);
  return state;
}
