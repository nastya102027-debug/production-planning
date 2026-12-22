import type { OneCClient } from "./one-c-client.js";
import { ProductionError } from "./production-rules.js";
import { isDateOnly, subtractWorkingDays } from "./working-days.js";

function dateOnly(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const date = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number(date.slice(0, 4)) >= 2000 && isDateOnly(date) ? date : null;
}

export async function readOrderSourceDates(client: OneCClient, externalId: string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(externalId)) throw new ProductionError(400, "Некорректный идентификатор заказа 1С");
  const [order] = await client.list<{ Старт?: unknown; Финиш?: unknown }>("Document_ЗаказНаПроизводство", {
    $top: 1, $filter: `Ref_Key eq guid'${externalId}'`, $select: "Старт,Финиш"
  });
  if (!order) throw new ProductionError(404, "Заказ не найден в 1С");
  return { start: dateOnly(order.Старт), finish: dateOnly(order.Финиш) };
}

export function resolveLaunchFinish(value: string | null | undefined, dueDate: Date | null): Date | null {
  if (value === null) return null;
  if (value !== undefined) return new Date(value);
  return dueDate ? subtractWorkingDays(dueDate, 3) : null;
}
