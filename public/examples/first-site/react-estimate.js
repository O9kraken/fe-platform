import { loadServiceCatalog } from "./catalog.js";
import { calculateEstimate, MAX_QUANTITY, readQuantity } from "./estimate.js?v=3";

const { createElement, useState } = window.React;
const root = window.ReactDOM.createRoot(document.querySelector("#react-estimate"));
const rubles = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 });
const catalogUrl = new URL("./catalog.json", import.meta.url);

function EstimateLine({ service, text, onChange }) {
  const fieldId = `quantity-${service.id}`;
  return createElement("div", { className: "estimate-line" },
    createElement("label", { htmlFor: fieldId }, `${service.name} (${rubles.format(service.unitPrice)} за единицу)`),
    createElement("input", {
      id: fieldId, type: "number", min: 0, max: MAX_QUANTITY, step: 1, value: text,
      "aria-invalid": readQuantity(text) === null, "aria-describedby": "react-quantity-guide",
      onChange: event => onChange(service.id, event.target.value),
    }),
  );
}

function Estimate({ services }) {
  const [values, setValues] = useState({});
  const [urgent, setUrgent] = useState(false);
  const textFor = id => Object.hasOwn(values, id) ? values[id] : "0";
  const lines = services.map(({ id, unitPrice }) => ({ unitPrice, quantity: readQuantity(textFor(id)) }));
  const invalid = lines.some(({ quantity }) => quantity === null);
  const estimate = invalid ? null : calculateEstimate(lines, urgent);

  function changeQuantity(id, text) {
    setValues(previous => ({ ...previous, [id]: text }));
  }

  return createElement("div", { className: "estimate-lines" },
    createElement("p", { id: "react-quantity-guide" }, `Целое число от 0 до ${MAX_QUANTITY}. Ноль исключает услугу из сметы.`),
    services.map(service => createElement(EstimateLine, {
      key: service.id, service, text: textFor(service.id), onChange: changeQuantity,
    })),
    createElement("label", { htmlFor: "react-urgent" },
      createElement("input", {
        id: "react-urgent", type: "checkbox", checked: urgent, onChange: event => setUrgent(event.target.checked),
      }), " Срочно (+25%)",
    ),
    createElement("output", null, estimate ? `Итого — ${rubles.format(estimate.total)}.` : "Исправь количество в отмеченных полях."),
  );
}

async function load() {
  root.render(createElement("p", { role: "status", className: "catalog-status" }, "Загружаю каталог…"));
  try {
    const request = url => fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-cache" });
    const services = await loadServiceCatalog(request, catalogUrl);
    if (services.length) root.render(createElement(Estimate, { services }));
    else root.render(createElement("p", { role: "status" }, "В каталоге пока нет услуг."));
  } catch {
    root.render(createElement("div", null,
      createElement("p", { role: "status" }, "Не удалось загрузить каталог."),
      createElement("button", { type: "button", onClick: load }, "Повторить загрузку"),
    ));
  }
}

load();
