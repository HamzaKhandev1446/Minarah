"use client";
import Link from "next/link";
import { useActionState } from "react";
import { saveMosqueSettings } from "@/app/admin/[mosqueId]/settings/actions";
import type { MosqueEntityInput } from "@/domain/administration";
export function MosqueSettingsForm({ mosqueId, revision, values, deletion = false }: { mosqueId: string; revision: number; values: MosqueEntityInput; deletion?: boolean }) {
  const [state,action,pending] = useActionState(saveMosqueSettings, { message: "", reloadRequired: false, deleted: false });
  const fields = [["name","Mosque name",160],["heading","Public heading (optional)",160],["sect","Sect / school of thought (optional, public)",120],["subSect","Sub-sect (optional, public)",120],["addressLine","Street address",250],["locality","Locality",120],["city","City",120]] as const;
  return <form action={action} className="form-stack">
    <input type="hidden" name="mosqueId" value={mosqueId} /><input type="hidden" name="revision" value={revision} /><input type="hidden" name="intent" value={deletion ? "delete" : "update"} />
    <fieldset disabled={pending || state.reloadRequired}>
      <legend>{deletion ? "Delete mosque from the public directory" : "Mosque details"}</legend>
      {deletion ? <><p>This hides the mosque, disables all member access and QR codes, and preserves timetable and audit history. Existing favourites will show it as unavailable. This cannot be undone from this screen.</p><label>Type {values.name} to confirm<input name="confirmation" required maxLength={160} autoComplete="off" /></label></> : fields.map(([key,label,max])=><label key={key}>{label}<input name={key} defaultValue={values[key]} maxLength={max} required={["name","addressLine","city"].includes(key)} minLength={["name","addressLine","city"].includes(key) ? 2 : undefined} /></label>)}
      <button className={deletion ? "button secondary" : "button"} disabled={pending || state.reloadRequired}>{pending ? "Saving…" : deletion ? "Delete mosque" : "Save mosque details"}</button>
    </fieldset><p role="status">{state.message}</p>
    {state.deleted ? <Link href="/admin">Return to My mosques</Link> : state.reloadRequired && <button type="button" className="button secondary" onClick={()=>window.location.reload()}>Reload mosque settings</button>}
  </form>;
}
