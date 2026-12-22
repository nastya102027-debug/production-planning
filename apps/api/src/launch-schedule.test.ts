import { describe, expect, it, vi } from "vitest";
import { readOrderSourceDates, resolveLaunchFinish } from "./launch-schedule.js";

describe("production launch dates", () => {
  it("reads start and finish from the matching 1C order without writing it", async () => {
    const list = vi.fn().mockResolvedValue([{ Старт: "2026-12-10T00:00:00", Финиш: "2026-12-22T00:00:00" }]);
    const id = "5ceff41a-ad01-11e6-95fb-005056010be4";
    expect(await readOrderSourceDates({ list } as never, id)).toEqual({ start: "2026-12-10", finish: "2026-12-22" });
    expect(list).toHaveBeenCalledOnce();
    expect(list.mock.calls[0][1].$filter).toContain(id);
  });

  it("leaves missing and invalid 1C dates empty", async () => {
    const list = vi.fn().mockResolvedValue([{ Старт: "0001-01-01T00:00:00", Финиш: "2026-02-31T00:00:00" }]);
    expect(await readOrderSourceDates({ list } as never, "5ceff41a-ad01-11e6-95fb-005056010be4")).toEqual({ start: null, finish: null });
    await expect(readOrderSourceDates({ list } as never, "invalid-id")).rejects.toThrow();
    expect(list).toHaveBeenCalledOnce();
  });

  it("uses the manually supplied finish, respects clearing it, and preserves the legacy default", () => {
    const due = new Date("2026-12-22T12:00:00Z");
    expect(resolveLaunchFinish("2026-12-18T12:00:00.000Z", due)?.toISOString()).toBe("2026-12-18T12:00:00.000Z");
    expect(resolveLaunchFinish(null, due)).toBeNull();
    expect(resolveLaunchFinish(undefined, due)?.toISOString()).toBe("2026-12-17T12:00:00.000Z");
  });
});
