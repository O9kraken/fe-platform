export function publicPostUrl(origin,slug) {
  if(typeof slug!=="string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return new URL(`/blog/${slug}`,origin).href;
}

export function buildPublicSitemap(origin,posts) {
  const home=new URL("/",origin).href;
  const entries=new Map([[home,{url:home}]]);
  for(const post of posts){
    if(post.status!=="published") continue;
    const url=publicPostUrl(origin,post.slug);
    if(!url || entries.has(url)) continue;
    const entry={url};
    if(post.updatedAt) entry.lastModified=post.updatedAt;
    entries.set(url,entry);
  }
  return [...entries.values()];
}
