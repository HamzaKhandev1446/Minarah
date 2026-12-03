"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseConfig } from "@/lib/config";
import { siteOrigin } from "@/lib/site-origin";

export interface PasswordState { message: string; complete: boolean }
export async function requestPasswordReset(_previous: PasswordState, form: FormData): Promise<PasswordState> {
  const email = z.email().max(254).safeParse(form.get("email"));
  if (!email.success) return { message: "Enter a valid email address.", complete: false };
  if (!getSupabaseConfig()) return { message: "Account recovery is temporarily unavailable.", complete: false };
  try {
    const db = await createClient();
    // Same response for unknown accounts, rejected requests and successful requests.
    // Provider-side auth rate limits apply; never disclose raw provider messages.
    await db.auth.resetPasswordForEmail(email.data, { redirectTo: `${siteOrigin()}/auth/recovery` });
  } catch {
    return { message: "Account recovery is temporarily unavailable. Please try again later.", complete: false };
  }
  return { message: "If this address can receive account recovery emails, a reset link has been requested. Check your inbox and spam folder. Open the link in this browser; wait before requesting another.", complete: true };
}

export async function replacePassword(_previous: PasswordState, form: FormData): Promise<PasswordState> {
  const parsed = z.object({ password: z.string().min(8).max(128), confirmation: z.string() })
    .refine(v => v.password === v.confirmation).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { message: "Use matching passwords of 8–128 characters.", complete: false };
  try {
    const db = await createClient();
    const { data, error } = await db.auth.getUser();
    if (error || !data.user) return { message: "Your recovery session has expired. Request a new reset link.", complete: true };
    const result = await db.auth.updateUser({ password: parsed.data.password });
    if (result.error) return { message: "The password change could not be confirmed. Request a new recovery link before retrying; your account may require a stronger password or a fresh session.", complete: true };
    try {
      const signedOut = await db.auth.signOut({ scope: "global" });
      if (signedOut.error) return { message: "Password updated. Other sessions could not be signed out; use Sign out and contact the administrator if this was an account-security recovery.", complete: true };
    } catch {
      return { message: "Password updated. Session sign-out could not be confirmed; use Sign out before signing in again.", complete: true };
    }
    return { message: "Password updated. Sign in with your new password.", complete: true };
  } catch {
    return { message: "Could not confirm the password change. Check whether the new password works, or request a fresh recovery link.", complete: true };
  }
}
