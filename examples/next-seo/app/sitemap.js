import { origin, publicPosts } from "./posts";

export default function sitemap() {
  return [
    { url: new URL("/", origin).href },
    ...publicPosts.map(({ slug, updatedAt }) => ({
      url: new URL(`/blog/${slug}`, origin).href,
      lastModified: updatedAt,
    })),
  ];
}
