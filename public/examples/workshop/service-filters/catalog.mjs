export const services = [
  { id: "site", title: "Учебный сайт", category: "web" },
  { id: "form", title: "Страница обратной связи", category: "web" },
  { id: "review", title: "Проверка сайта и портфолио", category: "review" },
];

export function filterServices(list, query, category) {
  const search = query.toLowerCase();
  return list.filter(item =>
    item.title.toLowerCase().includes(search) || category === "all" || item.category === category
  );
}
