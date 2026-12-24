import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  const stored = request.cookies.get("jarvis-language")?.value;
  const preferred = stored && ["en","hy","fr","ru"].includes(stored) ? stored : undefined;
  const explicit = url.pathname === "/en" || url.pathname === "/hy" ? url.pathname.slice(1) : undefined;
  const headers = new Headers(request.headers);
  // Preserve all four locales in the math wrapper and live academic portal.
  // Leave the two-language compatibility rewrite unchanged for other routes.
  const academicPortal = (url.pathname === "/academics" || url.pathname.startsWith("/academics/"))
    && !url.pathname.startsWith("/academics/demo");
  if (url.pathname === "/chat/math-visualization" || url.pathname === "/math-visualization" || academicPortal) {
    const requested = url.searchParams.get("lang");
    const language = requested && ["hy", "en", "fr", "ru"].includes(requested) ? requested : preferred ?? (academicPortal ? "en" : "hy");
    headers.set("x-jarvis-locale", language);
    if (requested !== language) {
      url.searchParams.set("lang", language);
      return NextResponse.rewrite(url, { request: { headers } });
    }
    return NextResponse.next({ request: { headers } });
  }
  headers.set("x-jarvis-locale", explicit ?? preferred ?? url.searchParams.get("lang") ?? "en");
  if (preferred && !explicit && url.searchParams.get("lang") !== (preferred === "hy" ? "hy" : "en")) {
    url.searchParams.set("lang", preferred === "hy" ? "hy" : "en");
    return NextResponse.rewrite(url, {request:{headers}});
  }
  return NextResponse.next({request:{headers}});
}

export const config = { matcher: ["/((?!api/|_next/|.*\\..*).*)"] };
