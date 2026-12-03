"use client";
import { useActionState } from "react";
import { signInWithGoogle } from "@/app/auth/actions";
export function GoogleSignIn({ configured, next }: { configured: boolean; next?: "/register-mosque" }) {
  const [state, action, pending] = useActionState(signInWithGoogle, { message: "" });
  return <form action={action} className="form-stack">
    {next && <input type="hidden" name="next" value={next} />}
    <button className="button" disabled={!configured || pending}>{pending ? "Connecting…" : "Continue with Google"}</button>
    <p role="status">{state.message}</p>
  </form>;
}
