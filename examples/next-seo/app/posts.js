export const origin = "https://studio.example";

const posts = [
  {
    slug: "hosting",
    status: "published",
    title: "Как выбрать хостинг",
    summary: "Что проверить перед размещением учебного проекта",
    updatedAt: "2026-12-01",
  },
  {
    slug: "deployment",
    status: "draft",
    title: "Подготовка развёртывания",
    summary: "Черновик для редактора",
  },
];

export const publicPosts = posts.filter((post) => post.status === "published");
