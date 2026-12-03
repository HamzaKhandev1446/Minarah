"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseConfig } from "@/lib/config";
import { siteOrigin } from "@/lib/site-origin";
export interface AuthState {
  message: string;
}
export async function signInWithGoogle(_previous: AuthState, form: FormData): Promise<AuthState> {
  const config = getSupabaseConfig();
  if (!config) return { message: "Google sign-in is not available yet." };
  let destination: string;
  try {
    const settings = await fetch(`${config.url.replace(/\/$/, "")}/auth/v1/settings`, {
      headers: { apikey: config.key }, cache: "no-store", signal: AbortSignal.timeout(10000),
    });
    const providers: unknown = await settings.json();
    const availability = z.object({ external: z.object({ google: z.boolean() }) }).safeParse(providers);
    if (!settings.ok || !availability.success || !availability.data.external.google) return { message: "Google sign-in is not enabled yet. Please contact the Minarah administrator or use your existing email account." };
    const db = await createClient();
    const next = form.get("next") === "/register-mosque" ? "?next=/register-mosque" : "";
    const { data, error } = await db.auth.signInWithOAuth({ provider: "google", options: {
      redirectTo: `${siteOrigin()}/auth/callback${next}`, skipBrowserRedirect: true,
      queryParams: { prompt: "select_account" },
    } });
    if (error || !data.url) return { message: "Google sign-in could not be started. Please try again or contact the administrator." };
    const url = new URL(data.url);
    if (url.origin !== new URL(config.url).origin || url.pathname !== "/auth/v1/authorize") throw new Error("Invalid authorization destination");
    destination = url.toString();
  } catch { return { message: "Google sign-in is temporarily unavailable. Please try again." }; }
  redirect(destination);
}
export async function authenticate(
  _previous: AuthState,
  form: FormData,
): Promise<AuthState> {
  if (!getSupabaseConfig())
    return {
      message:
        "Authentication needs the Supabase connection. The public demo remains available.",
    };
  const parsed = z
    .object({
      email: z.email().max(254),
      password: z.string().max(128),
      intent: z.enum(["login", "register", "resend"]),
    })
    .refine((value) => value.intent === "resend" || value.password.length >= 8)
    .safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return {
      message: "Enter a valid email and a password of 8–128 characters.",
    };
  const next =
    form.get("next") === "/register-mosque" ? "/register-mosque" : "/admin";
  const callback = `${siteOrigin()}/auth/callback${next === "/register-mosque" ? "?next=/register-mosque" : ""}`;
  try {
    const db = await createClient();
    if (parsed.data.intent === "resend") {
      const { error } = await db.auth.resend({
        type: "signup",
        email: parsed.data.email,
        options: { emailRedirectTo: callback },
      });
      return {
        message: error
          ? "A confirmation email could not be requested. Please wait before trying again."
          : "If this address has an unconfirmed account, a new confirmation email has been requested. Check your inbox and spam folder.",
      };
    }
    if (parsed.data.intent === "register") {
      const { error } = await db.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: { emailRedirectTo: callback },
      });
      return {
        message: error
          ? "Registration could not be completed. Try again later or sign in if you already have an account."
          : "Check your email to confirm your account, then sign in. Registration does not grant mosque management access.",
      };
    }
    const { error } = await db.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });
    if (error)
      return {
        message:
          "Sign-in failed. Check your email, password and account confirmation.",
      };
  } catch {
    return {
      message: "Authentication is temporarily unavailable. Please try again.",
    };
  }
  redirect(next);
}
export async function signOut() {
  const db = await createClient();
  const { error } = await db.auth.signOut();
  if (error) throw new Error("Sign-out failed. Please try again.");
  redirect("/auth/login");
}
