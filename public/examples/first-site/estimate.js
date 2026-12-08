export const MAX_QUANTITY = 10;
export const URGENCY_RATE = 0.25;

export async function loadServiceCatalog(request, url) {
  const response = await request(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const items = await response.json();
  if (!Array.isArray(items) || !items.every(item =>
    item && typeof item.id === "string" && /^[a-z][a-z0-9-]*$/.test(item.id) &&
    typeof item.name === "string" && item.name.trim() !== "" &&
    Number.isSafeInteger(item.unitPrice) && item.unitPrice >= 0
  ) || new Set(items.map(item => item.id)).size !== items.length) {
    throw new TypeError("Ожидался каталог услуг с уникальными идентификаторами, названиями и ценами.");
  }
  return items;
}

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
