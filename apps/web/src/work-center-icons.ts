import { createElement, type ComponentType, type ReactElement, type SVGProps } from "react";
import { Factory } from "lucide-react";

type WorkCenterIcon = ComponentType<SVGProps<SVGSVGElement>>;
const path = (d: string): ReactElement => createElement("path", { d, key: d });
const circle = (cx: number, cy: number, r: number): ReactElement => createElement("circle", { cx, cy, r, key: `${cx}-${cy}-${r}` });
const rect = (x: number, y: number, width: number, height: number, rx = 0): ReactElement => createElement("rect", { x, y, width, height, rx, key: `${x}-${y}-${width}-${height}` });
function machineIcon(name: string, ...shapes: ReactElement[]): WorkCenterIcon {
  return function MachineIcon(props) {
    return createElement("svg", { viewBox: "0 0 32 32", fill: "none", stroke: "currentColor", strokeWidth: 1.65, strokeLinecap: "round", strokeLinejoin: "round", "data-machine-icon": name, ...props }, ...shapes);
  };
}

// Small, consistent outlines of the actual equipment or workshop operation.
export const workCenterIcons: Record<string, WorkCenterIcon> = {
  "Гильотина": machineIcon("guillotine", rect(4, 4, 24, 4, 1), path("M6 8v17h4V17m16-9v17h-4V17M9 10l14 3v3H9zM3 25h26v3H3zM10 21h12M16 28v2")),
  "Гибка": machineIcon("press-brake", rect(4, 4, 24, 5, 1), path("M6 9v14m20-14v14M11 11h10l-5 5zM10 19l6 5 6-5M8 24h16v3H8zM3 28h26")),
  "Лазер": machineIcon("laser-cutter", path("M4 5h24v4H4zM7 9v15m18-15v15M12 9h8l-1 6-3 3-3-3zM16 19v2m0 2v2M5 24l21-3 3 3-21 4zM4 28h24")),
  "Малярка": machineIcon("paint-spray", path("M4 8h13l4 4-4 4H4zM8 16l2 9h4l-1-9M7 8V5h7v3M21 12h3M26 9l2-1m-2 4h3m-3 3 2 1M9 25h6")),
  "Малярка Порошок": machineIcon("powder-coating", path("M3 9h13l4 3-4 3H3zM7 15l2 9h4l-1-9M6 9V6h7v3M22 8h6v17h-6zM22 25l-2 3h10l-2-3"),circle(20, 9, .65),circle(20, 15, .65),circle(21, 12, .65),circle(19, 18, .65)),
  "Нитрид": machineIcon("vacuum-coating", path("M9 7c0-2 3-3 7-3s7 1 7 3v17c0 2-3 3-7 3s-7-1-7-3zM9 8c0 2 3 3 7 3s7-1 7-3M12 15h8M12 19h8M12 23h8M12 27v2m8-2v2M13 4V2h6v2"),circle(25, 16, 2)),
  "Антипальчик": machineIcon("protective-coating", path("M4 8h14v18H4zM7 12h8M7 16h6M7 20h5M21 10l5-2 4 2v5c0 4-2 6-4 7-3-1-5-3-5-7zM23.5 15l1.5 1.5 3-3M3 28h25")),
  "ОТК": machineIcon("quality-inspection", path("M4 7h15v18H4zM7 11h9M7 15h7M7 19h5M22 21l5 5m-9-10 2 2 4-4"),circle(21, 17, 6)),
  "Патина": machineIcon("patina-brush", path("M4 8h12v19H4zM6 11h8M6 24h8M25 4l3 3-9 10-3-3zM16 17c0 3-1 4-3 5 4 0 6-1 7-4M3 28h16")),
  "Пила": machineIcon("cutting-saw", path("M4 23h24v4H4zM7 27v2m18-2v2M16 4l1 2 2-1 1 2 2 0 0 2 2 1-1 2 1 2-2 1 0 2-2 0-1 2-2-1-1 2-1-2-2 1-1-2-2 0 0-2-2-1 1-2-1-2 2-1 0-2 2 0 1-2 2 1zM4 20h24"),circle(16, 12, 2)),
  "Сварка": machineIcon("welding", path("M4 4l10 10-3 3L1 7M14 14l3 3M5 27h11l5-5h7M7 23h8l3-3M20 14l1-3m2 6 3-1m-7 4 1 3m-3-4-3 1M21 19l2 2"),circle(19, 17, 1)),
  "Слесарка": machineIcon("bench-vice", path("M4 22h19v4H4zM7 13h4v9H7zM18 13h4v9h-4zM11 16h7M12 19h5M22 18h5m-1-2v4M3 27h22M4 7l4 4m-2-6 4 4m-2-6 4 4")),
  "Токарка ЧПУ": machineIcon("cnc-lathe", path("M4 5h24v21H4zM7 8h18v13H7zM9 12h4v5H9zM13 14h9M22 12v5M7 23h18M8 27v2m16-2v2"),circle(24, 23, .6)),
  "Фрезер ЧПУ": machineIcon("cnc-mill", path("M4 4h24v23H4zM7 7h18v17H7zM13 8h6v5h-6zM16 13v5m-2 0h4l-1 3h-2zM9 22h14M8 27v2m16-2v2"),circle(23, 9, .6)),
  "Фрезер ручной": machineIcon("manual-mill", path("M11 4h10v4H11zM14 8v10m4-10v10M13 18h6l-1 4h-4zM7 23h19v3H7zM10 26v3m14-3v3M21 9h4v8h-4"),circle(25, 13, 3),circle(25, 13, .7)),
  "Шлиф станок": machineIcon("belt-grinder", path("M7 7h14c4 0 6 3 6 7s-2 7-6 7H7c-3 0-5-3-5-7s2-7 5-7zM7 10h14c2 0 3 2 3 4s-1 4-3 4H7c-1 0-2-2-2-4s1-4 2-4zM9 22v4m13-4v4M5 27h21"),circle(7, 14, 1),circle(21, 14, 1)),
  "Шлифовка ручная": machineIcon("hand-sanding", path("M5 22l16-5 3 6-16 5zM7 20l2-6c1-2 3-2 4-1l2-2c2-1 4 0 4 2v4M11 13l1 4m3-6 1 5M3 29h25M24 13l3-1m-2-3 3-2"))
};

export function workCenterIcon(name: string): WorkCenterIcon {
  return workCenterIcons[name] ?? Factory;
}
