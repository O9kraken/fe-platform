/** @typedef {{unitPrice: number, quantity: number}} EstimateLine */

export const MAX_QUANTITY = 10;
export const URGENCY_RATE = 0.25;

/** @param {unknown} text */
export function readQuantity(text) {
  if (typeof text !== "string" || text.trim() === "") return null;
  const quantity = Number(text);
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_QUANTITY) return null;
  return quantity;
}

/**
 * @param {ReadonlyArray<EstimateLine>} lines
 * @param {boolean} urgent
 */
export function calculateEstimate(lines, urgent) {
  const subtotal = lines.reduce((sum, { unitPrice, quantity }) => sum + unitPrice * quantity, 0);
  const surcharge = urgent ? Math.round(subtotal * URGENCY_RATE) : 0;
  return { subtotal, surcharge, total: subtotal + surcharge };
}
