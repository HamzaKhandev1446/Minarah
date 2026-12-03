"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { z } from "zod";
export async function acceptNomination(
  _state: { message: string; reloadRequired: boolean },
  form: FormData,
) {
  const { db } = await requireUser();
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { message: "Invalid nomination.", reloadRequired: false };
  try {
    const { error } = await db.rpc("accept_moderator_nomination", { nomination_id: id.data });
    if (error) return { message: "Acceptance could not be confirmed. Reload My mosques before trying again. Check that your confirmed email matches the nomination.", reloadRequired: true };
  } catch {
    return { message: "Acceptance could not be confirmed. Reload My mosques and check your access before retrying.", reloadRequired: true };
  }
  try { revalidatePath("/admin"); } catch {
    return { message: "Associate access accepted. Reload My mosques to see your timetable.", reloadRequired: true };
  }
  return {
    message:
      "Associate access accepted. Open your mosque to see your assigned timetable permissions.",
    reloadRequired: true,
  };
}
