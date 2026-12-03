import { PasswordForm } from "@/features/account/components/password-form";
import { getSupabaseConfig } from "@/lib/config";
export const dynamic = "force-dynamic";
export default async function ForgotPassword({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const configured = Boolean(getSupabaseConfig());
  return <main id="main" className="detail-shell">
    <h1>Reset your password</h1>
    <p>Use the email address for your imam or associate account. Resetting your password does not change your mosque permissions.</p>
    {(await searchParams).error === "recovery" && <p className="notice error" role="alert">This recovery link could not be used. It may have expired or already been used. Request a new link and open it in the same browser.</p>}
    {!configured && <p role="alert">Account recovery is temporarily unavailable.</p>}
    <PasswordForm configured={configured} />
  </main>;
}
