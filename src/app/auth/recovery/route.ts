import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { siteOrigin } from "@/lib/site-origin";
export async function GET(request: Request) {
  const search = new URL(request.url).searchParams;
  let recovered = false;
  try {
    const code = search.get("code");
    const tokenHash = search.get("token_hash");
    if (code || (tokenHash && search.get("type") === "recovery")) {
      const db = await createClient();
      const { error } = code ? await db.auth.exchangeCodeForSession(code)
        : await db.auth.verifyOtp({ token_hash: tokenHash!, type: "recovery" });
      recovered = !error;
    }
  } catch { /* Expired links and transport failures use the same recovery page. */ }
  const response = NextResponse.redirect(new URL(recovered ? "/auth/update-password" : "/auth/forgot-password?error=recovery", siteOrigin()));
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
