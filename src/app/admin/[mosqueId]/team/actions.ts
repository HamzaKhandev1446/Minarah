"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireTeamManager } from "@/server/auth";

export interface TeamState {
  message: string;
  reloadRequired: boolean;
}
const input = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("update"), mosqueId: z.uuid(), id: z.uuid(), revision: z.coerce.number().int().positive(), name: z.string().trim().min(2).max(120), contact: z.string().trim().max(250), canEdit: z.boolean(), canPublish: z.boolean() }).refine(v => !v.canPublish || v.canEdit),
  z.object({ intent: z.literal("nominate"), mosqueId: z.uuid(), name: z.string().trim().min(2).max(120), email: z.email().max(254) }),
  z.object({ intent: z.literal("remove"), mosqueId: z.uuid(), id: z.uuid(), confirm: z.literal("yes") }),
  z.object({ intent: z.literal("revoke"), mosqueId: z.uuid(), id: z.uuid(), confirm: z.literal("yes") }),
]);
export async function manageTeam(_previous: TeamState, form: FormData): Promise<TeamState> {
  const parsed = input.safeParse({ ...Object.fromEntries(form), canEdit: form.get("canEdit") === "yes", canPublish: form.get("canPublish") === "yes" });
  if (!parsed.success) return { message: "Check the associate details and confirm removal when required.", reloadRequired: false };
  const value = parsed.data;
  const { db } = await requireTeamManager(value.mosqueId);
  try {
    const { error } = value.intent === "update"
      ? await db.rpc("update_mosque_associate", { target_mosque: value.mosqueId, nomination_id: value.id, expected_revision: value.revision, payload: { name: value.name, contact: value.contact, canEdit: value.canEdit, canPublish: value.canPublish } })
      : value.intent === "nominate"
      ? await db.rpc("nominate_mosque_associate", { target_mosque: value.mosqueId, nominee_name: value.name, nominee_email: value.email })
      : await db.rpc(value.intent === "remove" ? "remove_mosque_associate" : "revoke_mosque_associate", {
        target_mosque: value.mosqueId,
        ...(value.intent === "remove" ? { nomination_id: value.id } : { associate_id: value.id }),
      });
    if (error) {
      const known = ["22023", "23514", "23505", "42501", "40001"].includes(error.code);
      return {
        message: known
          ? "No change was made. Check permissions, duplicate email and the three-associate limit, then reload the team before retrying."
          : "Could not confirm the change. Reload the team and check its status before trying again.",
        reloadRequired: true,
      };
    }
  } catch {
    return { message: "Could not confirm the change. Reload the team and check its status before trying again.", reloadRequired: true };
  }
  try {
    revalidatePath(`/admin/${value.mosqueId}/team`);
    revalidatePath("/admin");
  } catch {
    return { message: "The change was saved. Reload to see the latest team.", reloadRequired: true };
  }
  return { message: value.intent === "nominate"
    ? "Associate nominated. Ask them to create or sign in to their own account with this email, confirm it, and accept from My mosques. No invitation email was sent."
    : value.intent === "update" ? "Associate details and permissions updated. Reload to see the latest team." : "Associate access or pending nomination removed. Existing timetable drafts and history are preserved.", reloadRequired: true };
}
