import type { OrderStatus, Organization } from "@prisma/client";

export type VersionedOneCOrder = { Ref_Key: string; DataVersion: string };

type OneCCustomerOrderNumber = {
  Number?: unknown;
  Комментарий?: unknown;
  НомерПоДаннымКлиента?: unknown;
  НомерЗаказаКлиента?: unknown;
  НомерЗаказаПокупателя?: unknown;
};

export function customerOrderNumberFromOneC(order: OneCCustomerOrderNumber, productionComment?: string): string | null {
  for (const raw of [order.НомерПоДаннымКлиента, order.НомерЗаказаКлиента, order.НомерЗаказаПокупателя]) {
    const value = typeof raw === "number" || typeof raw === "string" ? String(raw).trim() : "";
    if (value && !/^ЛТФР\s*-/iu.test(value) && value !== String(order.Number ?? "").trim()) return value;
  }
  for (const comment of [productionComment,order.Комментарий]) {
    const match = typeof comment==="string" && comment.match(/^\s*(?:заказ\s*)?№?\s*(\d{6})(?=\s|$|[,;])/iu);
    if (match) return match[1];
  }
  const number=String(order.Number??"").trim();
  return /^\d+$/.test(number) ? number : null;
}

export function isPartnerState(value:string){
  const key=value.toLowerCase().replaceAll("ё","е").replace(/[^а-я]/gu,"");
  return key.includes("партнерэконитрид");
}

export function mapOneCOrganization(value: string, state=""): Organization {
  const normalized = value.toLocaleLowerCase("ru-RU").replaceAll("ё", "е");
  if (isPartnerState(state) || normalized.includes("эконитрид")) return "ECONTRID";
  if (normalized.includes("ветров")) return "IP_VETROV";
  return "LATUNING";
}

export function mapOneCStatus(value: string): OrderStatus {
  const normalized = value.toLocaleLowerCase("ru-RU").replaceAll("ё", "е");
  if (normalized.includes("заверш")) return "COMPLETED";
  if (normalized.includes("закуп") || normalized.includes("обеспеч")) return "PROCUREMENT";
  if (normalized.includes("гп частично")) return "PARTIALLY_READY";
  if (normalized === "гп" || normalized.includes("готов")) return "READY_FOR_LAUNCH";
  if (/^(?:в )?производств(?:о|е)(?:$|[ ,(])/u.test(normalized.trim())) return "IN_PRODUCTION";
  return "DRAFT";
}

export function selectChangedOrders<T extends VersionedOneCOrder>(rows: T[], knownVersions: Map<string, string | null>): T[] {
  const unique = new Map(rows.map(row => [row.Ref_Key, row]));
  return [...unique.values()].filter(row => knownVersions.get(row.Ref_Key) !== row.DataVersion);
}

export function businessDays(startValue: string, finishValue: string): number {
  const start = new Date(startValue.slice(0, 10) + "T00:00:00Z");
  const finish = new Date(finishValue.slice(0, 10) + "T00:00:00Z");
  let count = 0;
  for (const day = new Date(start); day < finish; day.setUTCDate(day.getUTCDate() + 1)) {
    const weekday = day.getUTCDay();
    if (weekday !== 0 && weekday !== 6) count += 1;
  }
  return Math.max(1, count);
}
