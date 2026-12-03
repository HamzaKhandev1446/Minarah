"use client";
import Link from "next/link";
import { useActionState } from "react";
import { replacePassword, requestPasswordReset } from "@/app/auth/password-actions";
export function PasswordForm({ update = false, configured = true }: { update?: boolean; configured?: boolean }) {
  const [state, action, pending] = useActionState(update ? replacePassword : requestPasswordReset, { message: "", complete: false });
  return <form action={action} className="form-stack">
    <fieldset disabled={pending || state.complete || !configured}>
      <legend>{update ? "Choose your new password" : "Request a recovery email"}</legend>
      {update ? <>
        <label>New password<input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></label>
        <label>Confirm new password<input name="confirmation" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></label>
      </> : <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>}
      <button className="button" disabled={pending || state.complete || !configured}>{pending ? "Please wait…" : update ? "Update password" : "Request reset link"}</button>
    </fieldset>
    <p role="status">{state.message}</p>
    <Link href="/auth/login">Back to sign in</Link>
    {update && <Link href="/auth/forgot-password">Request a new recovery link</Link>}
  </form>;
}
