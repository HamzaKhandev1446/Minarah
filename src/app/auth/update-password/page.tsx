import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseConfig } from "@/lib/config";
import { PasswordForm } from "@/features/account/components/password-form";
export const dynamic = "force-dynamic";
export default async function UpdatePassword() {
  if (!getSupabaseConfig()) redirect("/auth/forgot-password?error=recovery");
  const db = await createClient();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) redirect("/auth/forgot-password?error=recovery");
  return <main id="main" className="detail-shell"><h1>Set a new password</h1><PasswordForm update /></main>;
}
