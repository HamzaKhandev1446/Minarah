import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { rpc, requireMember, revalidatePath } = vi.hoisted(() => ({
  rpc: vi.fn(),
  requireMember: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/auth", () => ({ requireMember }));
vi.mock("next/cache", () => ({ revalidatePath }));
import { saveSchedule } from "@/app/admin/[mosqueId]/actions";
const id = "00000000-0000-4000-8000-000000000001";
const previous = {
  message: "",
  draftId: null,
  revision: null,
  published: false,
  reloadRequired: false,
};
function form(existing = false) {
  const result = new FormData();
  result.set("mosqueId", id);
  result.set("intent", "publish");
  if (existing) {
    result.set("draftId", id);
    result.set("revision", "4");
  }
  result.set(
    "payload",
    JSON.stringify({
      effectiveFrom: "2030-01-01",
      effectiveTo: null,
      entries: ["fajr", "dhuhr", "asr", "maghrib", "isha"].map((prayer) => ({
        prayer,
        localTime: "12:00",
      })),
      jumuahSessions: [],
      overrides: [],
    }),
  );
  return result;
}
beforeEach(() => {
  vi.resetAllMocks();
  requireMember.mockResolvedValue({ db: { rpc } });
});
it.each([false, true])(
  "publishes only the revision produced by this save (existing: %s)",
  async (existing) => {
    rpc
      .mockResolvedValueOnce({ data: id, error: null })
      .mockResolvedValueOnce({ error: { code: "40001" } });
    const state = await saveSchedule(previous, form(existing));
    expect(rpc).toHaveBeenCalledWith(
      "save_schedule_draft",
      expect.objectContaining({ effective_end: null }),
    );
    expect(rpc).toHaveBeenLastCalledWith("publish_schedule", {
      target_schedule: id,
      expected_revision: existing ? 5 : 1,
    });
    expect(state.published).toBe(false);
    expect(state.revision).toBe(existing ? 5 : 1);
    expect(revalidatePath).not.toHaveBeenCalled();
  },
);
it("checks membership before touching a draft", async () => {
  requireMember.mockRejectedValue(new Error("Forbidden"));
  await expect(saveSchedule(previous, form())).rejects.toThrow("Forbidden");
  expect(rpc).not.toHaveBeenCalled();
});
it("retains the existing draft identity after a validation error", async () => {
  const invalid = form(true);
  invalid.set("payload", JSON.stringify({ effectiveFrom: "invalid" }));
  const state = await saveSchedule(previous, invalid);
  expect(state.draftId).toBe(id);
  expect(state.revision).toBe(4);
  expect(state.published).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});

it.each(["draft-only", "revision-only", "invalid-intent", "invalid-id"])(
  "rejects invalid request identity before database access (%s)",
  async (invalidCase) => {
    const input = form(true);
    if (invalidCase === "draft-only") input.delete("revision");
    if (invalidCase === "revision-only") input.delete("draftId");
    if (invalidCase === "invalid-intent") input.set("intent", "unsafe");
    if (invalidCase === "invalid-id") input.set("mosqueId", "invalid");
    const state = await saveSchedule(previous, input);
    expect(state.reloadRequired).toBe(true);
    expect(requireMember).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  },
);

it("saves a private draft using timetable authorization without publishing", async () => {
  const input = form();
  input.set("intent", "save");
  rpc.mockResolvedValue({ data: id, error: null });
  const state = await saveSchedule(previous, input);
  expect(requireMember).toHaveBeenCalledWith(id, true);
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(state).toMatchObject({
    draftId: id,
    revision: 1,
    published: false,
    reloadRequired: false,
  });
});

it("canonicalizes protected arrays to the database order for moderators", async () => {
  const input = form();
  input.set("intent", "save");
  const payload = JSON.parse(String(input.get("payload")));
  payload.overrides = ["fajr", "dhuhr", "asr"].map((prayer) => ({
    localDate: "2030-01-02",
    prayer,
    localTime: "12:00",
  }));
  payload.jumuahSessions = [
    { position: 2, localTime: "14:00", label: null },
    { position: 1, localTime: "13:00", label: null },
  ];
  input.set("payload", JSON.stringify(payload));
  rpc.mockResolvedValue({ data: id, error: null });
  await saveSchedule(previous, input);
  const parameters = rpc.mock.calls[0]![1];
  expect(parameters.overrides.map((o: { prayer: string }) => o.prayer)).toEqual(
    ["asr", "dhuhr", "fajr"],
  );
  expect(
    parameters.friday_sessions.map((s: { position: number }) => s.position),
  ).toEqual([1, 2]);
});

it("does not turn an acknowledged publication into a failure when refresh fails", async () => {
  rpc
    .mockResolvedValueOnce({ data: id, error: null })
    .mockResolvedValueOnce({ error: null });
  revalidatePath.mockImplementation(() => {
    throw Error("refresh unavailable");
  });
  const state = await saveSchedule(previous, form());
  expect(requireMember).toHaveBeenCalledWith(id, "publish");
  expect(state).toMatchObject({
    published: true,
    draftId: null,
    revision: null,
    reloadRequired: true,
  });
  expect(state.message).toContain("Published successfully");
});

it.each(["returned-error", "thrown-error"])(
  "requires reconciliation after uncertain publication (%s)",
  async (kind) => {
    rpc.mockResolvedValueOnce({ data: id, error: null });
    if (kind === "returned-error")
      rpc.mockResolvedValueOnce({
        error: { code: "", message: "fetch failed" },
      });
    else rpc.mockRejectedValueOnce(new Error("response lost after commit"));
    const state = await saveSchedule(previous, form());
    expect(state).toMatchObject({
      published: false,
      draftId: id,
      revision: 1,
      reloadRequired: true,
    });
    expect(state.message).toContain("could not confirm");
    expect(state.message).not.toContain("Public times have not changed");
    expect(rpc).toHaveBeenCalledTimes(2);
  },
);

it("blocks retry after an uncertain draft save", async () => {
  rpc.mockResolvedValue({ data: null, error: { code: "" } });
  const state = await saveSchedule(previous, form(true));
  expect(state).toMatchObject({
    draftId: id,
    revision: 4,
    reloadRequired: true,
  });
  expect(state.message).toContain("could not confirm");
  expect(rpc).toHaveBeenCalledTimes(1);
});
