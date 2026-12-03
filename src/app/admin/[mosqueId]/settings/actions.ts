"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireTeamManager } from "@/server/auth";
import { mosqueEntitySchema } from "@/domain/administration";
export interface MosqueSettingsState { message: string; reloadRequired: boolean; deleted: boolean }
export async function saveMosqueSettings(_state: MosqueSettingsState, form: FormData): Promise<MosqueSettingsState> {
  const base = { message: "", reloadRequired: false, deleted: false };
  const parsed = z.object({ mosqueId: z.uuid(), revision: z.coerce.number().int().positive(), intent: z.enum(["update", "delete"]) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ...base, message: "Invalid request. Reload mosque settings.", reloadRequired: true };
  const values = parsed.data;
  const details = mosqueEntitySchema.safeParse(Object.fromEntries(form));
  const confirmation = z.string().min(2).max(160).safeParse(form.get("confirmation"));
  if ((values.intent === "update" && !details.success) || (values.intent === "delete" && !confirmation.success)) return { ...base, message: "Check the mosque details or type the exact name to confirm deletion." };
  const { db } = await requireTeamManager(values.mosqueId);
  try {
    const result = values.intent === "update"
      ? await db.rpc("update_mosque_entity", { target_mosque: values.mosqueId, expected_revision: values.revision, payload: details.data })
      : await db.rpc("delete_mosque_entity", { target_mosque: values.mosqueId, expected_revision: values.revision, confirmation: confirmation.data });
    if (result.error) return { ...base, reloadRequired: true, message: ["42501", "40001", "22023", "23514"].includes(result.error.code) ? "The change was rejected. Check your permissions, current version and confirmation, then reload." : "Could not confirm the change. Check the public mosque page and settings before retrying." };
  } catch { return { ...base, reloadRequired: true, message: "Could not confirm the change. Check the public mosque page and settings before retrying." }; }
  const message = values.intent === "delete" ? "Mosque removed from public discovery. Access and QR codes are disabled; audit and timetable history are retained." : "Mosque details saved. Reload to see the latest version.";
  try { revalidatePath("/admin"); revalidatePath(`/admin/${values.mosqueId}`); revalidatePath(`/admin/${values.mosqueId}/settings`); revalidatePath("/mosques/[slug]", "page"); } catch { /* The database acknowledged this operation; do not report a failed write. */ }
  return { message, reloadRequired: true, deleted: values.intent === "delete" };
}
