import { notFound } from "next/navigation";
import { publicPosts } from "../../posts";

export const dynamicParams = false;

export function generateStaticParams() {
  return publicPosts.map(({ slug }) => ({ slug }));
}

async function getPublicPost(params) {
  const { slug } = await params;
  const post = publicPosts.find((entry) => entry.slug === slug);
  if (!post) notFound();
  return post;
}

export async function generateMetadata({ params }) {
  const { slug, title, summary } = await getPublicPost(params);
  const path = `/blog/${slug}`;
  return {
    title,
    description: summary,
    alternates: { canonical: path },
    openGraph: { type: "article", title, description: summary, url: path },
  };
}

export default async function PostPage({ params }) {
  const { title, summary } = await getPublicPost(params);
  return (
    <main>
      <h1>{title}</h1>
      <p>{summary}</p>
    </main>
  );
}
