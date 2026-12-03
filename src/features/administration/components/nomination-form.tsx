"use client";
import { useActionState } from "react";
import { acceptNomination } from "@/app/admin/nomination-actions";
export function NominationForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(acceptNomination, {
    message: "",
    reloadRequired: false,
  });
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button className="button" disabled={pending || state.reloadRequired}>
        Accept associate access
      </button>
      <p role="status">{state.message}</p>
      {state.reloadRequired && <button type="button" className="button secondary" onClick={() => window.location.reload()}>Reload My mosques</button>}
    </form>
  );
}
