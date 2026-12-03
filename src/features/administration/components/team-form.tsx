"use client";
import { useActionState } from "react";
import { manageTeam } from "@/app/admin/[mosqueId]/team/actions";

export function TeamForm({ mosqueId, removal, associate }: {
  mosqueId: string;
  removal?: { id: string; intent: "remove" | "revoke"; label: string };
  associate?: { id: string; revision: number; name: string; contact: string; can_edit_times: boolean; can_publish_times: boolean };
}) {
  const [state, action, pending] = useActionState(manageTeam, { message: "", reloadRequired: false });
  return <form action={action} className="form-stack">
    <input type="hidden" name="mosqueId" value={mosqueId} />
    <input type="hidden" name="intent" value={removal?.intent ?? (associate ? "update" : "nominate")} />
    {associate && <><input type="hidden" name="id" value={associate.id} /><input type="hidden" name="revision" value={associate.revision} /></>}
    {removal && <input type="hidden" name="id" value={removal.id} />}
    <fieldset disabled={pending || state.reloadRequired}>
      <legend>{removal ? removal.label : associate ? "Edit associate details and rights" : "Nominate an associate"}</legend>
      {removal ? <label><input type="checkbox" name="confirm" value="yes" required /> Confirm removing this nomination or associate access.</label> : <>
        <label>Associate name<input name="name" defaultValue={associate?.name} minLength={2} maxLength={120} required autoComplete="off" /></label>
        {associate ? <>
          <label>Contact details<input name="contact" defaultValue={associate.contact} maxLength={250} autoComplete="off" /></label>
          <label><input type="checkbox" name="canEdit" value="yes" defaultChecked={associate.can_edit_times} /> Can edit prayer times</label>
          <label><input type="checkbox" name="canPublish" value="yes" defaultChecked={associate.can_publish_times} /> Can publish prayer times (requires editing)</label>
          <p>These rights never grant mosque-detail editing, deletion or team management.</p>
        </> : <><label>Associate email<input name="email" type="email" maxLength={254} required autoComplete="off" /></label><p>New associates can edit and publish prayer times. You can adjust these rights before they accept.</p></>}
      </>}
      <button className={removal ? "button secondary" : "button"} disabled={pending || state.reloadRequired}>
        {pending ? "Saving…" : removal ? "Remove access" : associate ? "Save associate changes" : "Nominate associate"}
      </button>
    </fieldset>
    <p role="status">{state.message}</p>
    {state.reloadRequired && <button className="button secondary" type="button" onClick={() => window.location.reload()}>Reload team</button>}
  </form>;
}
