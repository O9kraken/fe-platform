import assert from "node:assert/strict";
import test from "node:test";
import {buildPublicSitemap,publicPostUrl} from "../public/examples/next-seo/sitemap.js";

test("учебная карта сайта использует абсолютные адреса и дату изменения из каталога",()=>{
  const origin="https://studio.example";
  const posts=[{slug:"first-site",status:"published",updatedAt:"2026-11-18"},{slug:"unfinished",status:"draft"},
    {slug:"first-site",status:"published"},{slug:"../admin",status:"published"},{slug:"second-site",status:"published"}];
  assert.deepEqual(buildPublicSitemap(origin,posts),[
    {url:`${origin}/`},
    {url:publicPostUrl(origin,"first-site"),lastModified:"2026-11-18"},
    {url:`${origin}/blog/second-site`},
  ]);
  assert.equal(publicPostUrl(origin,"first-site?utm_source=demo"),null);
});
