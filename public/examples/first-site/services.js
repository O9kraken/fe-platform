import { calculateEstimate, MAX_QUANTITY, readQuantity, services } from "./estimate.js?v=1";

const form = document.querySelector("#estimate-form");
const container = document.querySelector("#estimate-lines");
const urgent = document.querySelector("#urgent");
const error = document.querySelector("#estimate-error");
const result = document.querySelector("#estimate-result");
const formatRubles = new Intl.NumberFormat("ru-RU", {
  style: "currency",
  currency: "RUB",
  maximumFractionDigits: 0,
});

const inputs = services.map(({ id, name, unitPrice }) => {
  const row = document.createElement("div");
  row.className = "estimate-line";

  const label = document.createElement("label");
  label.htmlFor = `quantity-${id}`;
  label.textContent = `${name} (${formatRubles.format(unitPrice)} за единицу)`;

  const input = document.createElement("input");
  input.id = label.htmlFor;
  input.name = id;
  input.type = "number";
  input.min = "0";
  input.max = String(MAX_QUANTITY);
  input.step = "1";
  input.value = "0";
  input.setAttribute("aria-describedby", "quantity-guide");

  row.append(label, input);
  container.append(row);
  return { input, name, unitPrice };
});
result.htmlFor.add(urgent.id, ...inputs.map(({ input }) => input.id));

function clearFeedback() {
  error.textContent = "";
  result.value = "";
  for (const { input } of inputs) {
    input.removeAttribute("aria-invalid");
    input.setAttribute("aria-describedby", "quantity-guide");
  }
}

form.addEventListener("input", clearFeedback);
form.addEventListener("submit", event => {
  event.preventDefault();
  clearFeedback();

  const lines = [];
  for (const { input, name, unitPrice } of inputs) {
    const quantity = readQuantity(input.value);
    if (quantity === null) {
      error.textContent = `${name}. Введи целое число от 0 до ${MAX_QUANTITY}.`;
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", "quantity-guide estimate-error");
      input.focus();
      return;
    }
    lines.push({ unitPrice, quantity });
  }

  if (lines.every(line => line.quantity === 0)) {
    error.textContent = "Укажи количество хотя бы одной услуги.";
    return;
  }

  const { subtotal, surcharge, total } = calculateEstimate(lines, urgent.checked);
  const parts = [`Услуги — ${formatRubles.format(subtotal)}.`];
  if (surcharge > 0) parts.push(`Срочность — ${formatRubles.format(surcharge)}.`);
  parts.push(`Итого — ${formatRubles.format(total)}.`);
  result.value = parts.join(" ");
});

form.hidden = false;
