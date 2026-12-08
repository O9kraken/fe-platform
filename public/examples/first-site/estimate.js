export const MAX_QUANTITY = 10;
export const URGENCY_RATE = 0.25;

export const services = [
  { id: "website", name: "Одностраничный сайт", unitPrice: 20000 },
  { id: "form", name: "Страница обратной связи", unitPrice: 5000 },
  { id: "review", name: "Проверка портфолио", unitPrice: 3000 },
];

export function readQuantity(text) {
  if (typeof text !== "string" || text.trim() === "") return null;
  const quantity = Number(text);
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_QUANTITY) return null;
  return quantity;
}

export function calculateEstimate(lines, urgent) {
  const subtotal = lines.reduce((sum, { unitPrice, quantity }) => sum + unitPrice * quantity, 0);
  const surcharge = urgent ? Math.round(subtotal * URGENCY_RATE) : 0;
  return { subtotal, surcharge, total: subtotal + surcharge };
}
