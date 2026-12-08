const webDirections = [
  ["fullstack", /\bfull[\s-]*stack\b|фулл?[\s-]*ст[еэ]к/iu],
  ["frontend", /\bfront[\s-]*end\b|фронт[\s-]*[еэ]нд/iu],
  ["backend", /\bback[\s-]*end\b|б[еэ]к[\s-]*[еэ]нд/iu],
];

export function webDirection(title, tags) {
  const matches = text => webDirections.filter(([, pattern]) => pattern.test(text)).map(([key]) => key);
  const byTitle = matches(title);
  if (byTitle.length) return byTitle[0];
  const byTag = matches(Array.isArray(tags) ? tags.join(" ") : "");
  return byTag.length === 1 ? byTag[0] : null;
}

export function statedSalary(min, max, currency, period) {
  const salaryMin = Number.isFinite(min) ? min : null;
  const salaryMax = Number.isFinite(max) ? max : null;
  if (salaryMin === null && salaryMax === null || typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency) ||
      [salaryMin,salaryMax].some(value=>value !== null && (value < 0 || value > 10 ** 12)) ||
      salaryMin !== null && salaryMax !== null && salaryMin > salaryMax) return {};
  return {salaryMin,salaryMax,currency,salaryPeriod:period};
}

export function feedDate(value) {
  if (typeof value !== "string") return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export const feedText = (value, limit) => typeof value === "string" ? value.trim().slice(0,limit) || null : null;
