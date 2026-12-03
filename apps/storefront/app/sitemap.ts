import type { MetadataRoute } from "next";
import type { Category, List } from "../lib/api";
import { publicData } from "../lib/public-data";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const [categories, first] = await Promise.all([publicData<Category[]>("catalog/categories"), publicData<List>("catalog/products")]);
  const pages = [first];
  for (let page = 2; first && page <= Math.min(30, Math.ceil(first.total / first.pageSize)); page++) pages.push(await publicData<List>("catalog/products?page=" + page));
  return ["/", "/shop", "/collections", "/our-story", "/about", "/quality", "/contact", "/faq", "/wholesale", ...(categories ?? []).map(row => "/collections/" + row.slug), ...pages.flatMap(page => page?.items.map(row => "/products/" + row.slug) ?? [])].map(path => ({ url: new URL(path, base).href }));
}
