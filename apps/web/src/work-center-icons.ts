import { CircleDot, Cog, Disc3, Drill, Droplet, Eye, Factory, Fingerprint, Flame, FoldVertical, Hand, Hammer, Layers3, Paintbrush, ScanLine, Scissors, SprayCan, Wrench, type LucideIcon } from "lucide-react";

export const workCenterIcons: Record<string, LucideIcon> = {
  "Лазер": ScanLine,
  "Гибка": FoldVertical,
  "Гильотина": Scissors,
  "Малярка": Paintbrush,
  "Малярка Порошок": SprayCan,
  "Нитрид": Layers3,
  "Антипальчик": Fingerprint,
  "ОТК": Eye,
  "Патина": Droplet,
  "Пила": Disc3,
  "Сварка": Flame,
  "Слесарка": Wrench,
  "Токарка ЧПУ": Cog,
  "Фрезер ЧПУ": Drill,
  "Фрезер ручной": Hammer,
  "Шлиф станок": CircleDot,
  "Шлифовка ручная": Hand
};

export function workCenterIcon(name: string): LucideIcon {
  return workCenterIcons[name] ?? Factory;
}
