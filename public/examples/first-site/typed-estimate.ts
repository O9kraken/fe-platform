import { calculateEstimate, readQuantity } from "./estimate.js";
import type { CatalogItem } from "./catalog.js";

export type EstimateResult =
  | { ok: true; amount: number }
  | { ok: false; message: string };

export function estimateOne(service: CatalogItem, input: unknown, urgent: boolean): EstimateResult {
  const quantity = readQuantity(input);
  if (quantity === null) return { ok: false, message: "Введи целое число от 0 до 10." };
  const estimate = calculateEstimate([{ unitPrice: service.unitPrice, quantity }], urgent);
  return { ok: true, amount: estimate.total };
}

const service: CatalogItem = { id: "website", name: "Одностраничный сайт", unitPrice: 20000 };
export const rushExample = estimateOne(service, "2", true);
