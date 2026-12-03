"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireMember } from "@/server/auth";
import { scheduleDraftSchema } from "@/domain/validation";
import { reportOperationalEvent } from "@/server/operational-events";

export interface EditorState {
  message: string;
  draftId: string | null;
  revision: number | null;
  published: boolean;
  reloadRequired: boolean;
}

export async function saveSchedule(
  _previous: EditorState,
  form: FormData,
): Promise<EditorState> {
  const base: EditorState = {
    message: "",
    draftId: null,
    revision: null,
    published: false,
    reloadRequired: false,
  };
  const request = z
    .object({
      mosqueId: z.uuid(),
      intent: z.enum(["save", "publish"]),
      draftId: z.uuid().nullable(),
      revision: z.coerce.number().int().positive().nullable(),
    })
    .refine((v) => (v.draftId === null) === (v.revision === null))
    .safeParse({
      mosqueId: form.get("mosqueId"),
      intent: form.get("intent"),
      draftId: form.get("draftId") || null,
      revision: form.get("revision") || null,
    });
  if (!request.success)
    return {
      ...base,
      message: "Invalid timetable request. Reload the editor before saving.",
      reloadRequired: true,
    };
  const { mosqueId, intent } = request.data;
  let { draftId, revision } = request.data;
  // Never trust the previous client state for identity, permissions or revision.
  const { db } = await requireMember(mosqueId, intent === "save" ? true : "publish");
  let payload: z.infer<typeof scheduleDraftSchema>;
  try {
    const raw = form.get("payload");
    if (typeof raw !== "string" || raw.length > 100000)
      throw new Error("Invalid payload");
    payload = scheduleDraftSchema.parse({ ...JSON.parse(raw), mosqueId });
  } catch {
    return {
      ...base,
      draftId,
      revision,
      message:
        "Check all five times, dates, Friday sessions and overrides. No changes were submitted.",
    };
  }

  let stage: "save" | "publish" = "save";
  try {
    const { data, error } = await db.rpc("save_schedule_draft", {
      target_mosque: mosqueId,
      effective_start: payload.effectiveFrom,
      effective_end: payload.effectiveTo,
      entries: payload.entries,
      friday_sessions: [...payload.jumuahSessions].sort(
        (a, b) => a.position - b.position,
      ),
      // SQL compares moderator-protected arrays ordered by date/prayer, not UI prayer order.
      overrides: [...payload.overrides].sort(
        (a, b) =>
          a.localDate.localeCompare(b.localDate) ||
          a.prayer.localeCompare(b.prayer),
      ),
      draft_id: draftId,
      expected_revision: revision,
    });
    if (error) {
      const conflict = error.code === "40001";
      const rejected = [
        "22023",
        "42501",
        "23505",
        "23514",
        "23P01",
        "22007",
        "22008",
      ].includes(error.code);
      return {
        ...base,
        draftId,
        revision,
        reloadRequired: conflict || !rejected,
        message: conflict
          ? "This draft changed elsewhere. Your entries are still here. Reload the latest timetable before saving again."
          : rejected
            ? "Draft was not saved. Check dates, times and your membership. Public times have not changed."
            : "We could not confirm whether the draft was saved. Your entries are still here. Reload and check the saved drafts before retrying.",
      };
    }
    revision = draftId === null ? 1 : revision! + 1;
    draftId = z.uuid().parse(data);
    const publicationConfirmed = intent === "publish";
    if (publicationConfirmed) {
      stage = "publish";
      const publication = await db.rpc("publish_schedule", {
        target_schedule: draftId,
        expected_revision: revision,
      });
      if (publication.error) {
        reportOperationalEvent("publication_failed");
        const rejected = ["40001", "22023", "42501", "23P01", "23514"].includes(
          publication.error.code,
        );
        return {
          ...base,
          draftId,
          revision,
          reloadRequired: true,
          message: rejected
            ? "Draft saved, but this publication was rejected. Reload to review the latest timetable and permissions before retrying."
            : "Draft saved, but we could not confirm the publication result. Check the public timetable and history after reloading before trying again.",
        };
      }
    }
    // Cache invalidation cannot reverse a committed database write.
    try {
      revalidatePath("/admin/" + mosqueId);
      if (publicationConfirmed) revalidatePath("/", "layout");
    } catch {
      return {
        ...base,
        draftId: publicationConfirmed ? null : draftId,
        revision: publicationConfirmed ? null : revision,
        published: publicationConfirmed,
        reloadRequired: true,
        message: publicationConfirmed
          ? "Published successfully, but the page could not refresh. Reload to see the latest timetable."
          : "Draft saved, but the page could not refresh. Reload before editing again. Public times have not changed.",
      };
    }
    return {
      ...base,
      draftId: publicationConfirmed ? null : draftId,
      revision: publicationConfirmed ? null : revision,
      published: publicationConfirmed,
      message: publicationConfirmed
        ? "Published successfully. Public users will see these times when they refresh."
        : "Draft saved. Public times have not changed.",
    };
  } catch {
    if (stage === "publish") reportOperationalEvent("publication_failed");
    return {
      ...base,
      draftId,
      revision,
      reloadRequired: true,
      message:
        stage === "publish"
          ? "Draft saved, but we could not confirm the publication result. Reload and check the public timetable and history before retrying."
          : "We could not confirm whether the draft was saved. Reload and check the saved drafts before retrying.",
    };
  }
}
