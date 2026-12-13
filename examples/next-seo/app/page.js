import Link from "next/link";
import { publicPosts } from "./posts";

export const metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <main>
      <h1>Статьи учебной студии</h1>
      <ul>
        {publicPosts.map(({ slug, title }) => (
          <li key={slug}><Link href={`/blog/${slug}`}>{title}</Link></li>
        ))}
      </ul>
    </main>
  );
}
