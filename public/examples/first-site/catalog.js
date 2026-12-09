/** @typedef {{id: string, name: string, unitPrice: number}} CatalogItem */

/**
 * @param {unknown} item
 * @returns {item is CatalogItem}
 */
function isCatalogItem(item) {
  return typeof item === "object" && item !== null &&
    "id" in item && typeof item.id === "string" && /^[a-z][a-z0-9-]*$/.test(item.id) &&
    "name" in item && typeof item.name === "string" && item.name.trim() !== "" &&
    "unitPrice" in item && typeof item.unitPrice === "number" && Number.isSafeInteger(item.unitPrice) && item.unitPrice >= 0;
}

/**
 * @param {(url: string | URL) => Promise<Response>} request
 * @param {string | URL} url
 * @returns {Promise<CatalogItem[]>}
 */
export async function loadServiceCatalog(request, url) {
  const response = await request(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  /** @type {unknown} */
  const items = await response.json();
  if (!Array.isArray(items) || !items.every(isCatalogItem) || new Set(items.map(item => item.id)).size !== items.length) {
    throw new TypeError("Ожидался каталог услуг с уникальными идентификаторами, названиями и ценами.");
  }
  return items;
}
