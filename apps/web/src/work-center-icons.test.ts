import { describe, expect, it } from "vitest";
import { Factory } from "lucide-react";
import { workCenterIcon, workCenterIcons } from "./work-center-icons";

describe("work center icons", () => {
  it("provides a distinct icon for each standard work center", () => {
    expect(Object.keys(workCenterIcons)).toHaveLength(17);
    expect(new Set(Object.values(workCenterIcons)).size).toBe(17);
    expect(workCenterIcon("Антипальчик")).toBe(workCenterIcons["Антипальчик"]);
  });
  it("shows a fallback for an unfamiliar work center", () => {
    expect(workCenterIcon("Новый участок")).toBe(Factory);
  });
});
