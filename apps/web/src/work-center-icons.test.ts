import { describe, expect, it } from "vitest";
import { Factory } from "lucide-react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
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
  it("renders custom scalable machine drawings for every standard center", () => {
    for (const Icon of Object.values(workCenterIcons)) {
      const svg = renderToStaticMarkup(createElement(Icon));
      expect(svg).toContain('viewBox="0 0 32 32"');
      expect(svg).toContain('data-machine-icon=');
    }
    expect(renderToStaticMarkup(createElement(workCenterIcon("Гильотина")))).toContain('data-machine-icon="guillotine"');
  });
});
