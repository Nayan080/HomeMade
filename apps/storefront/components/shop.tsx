import Link from "next/link";
import { ProductGrid } from "./catalog";
import type { Category, List } from "../lib/api";
import { publicData } from "../lib/public-data";

type Filter = Record<string, string | string[] | undefined>;
export async function Shop({ filters, category }: { filters: Filter; category?: string }) {
  const pick = (key: string) => typeof filters[key] === "string" ? filters[key] : "";
  const query = new URLSearchParams();
  const q = String(pick("q")).slice(0, 100);
  const page = Math.max(1, Math.min(10000, Number(pick("page")) || 1));
  const sort = pick("sort") === "name" ? "name" : "new";
  const current = category || (String(pick("category")).match(/^[a-z0-9-]+$/)?.[0] ?? "");
  if (q) query.set("q", q);
  if (current) query.set("category", current);
  query.set("page", String(page));
  query.set("sort", sort);
  const [data, categories] = await Promise.all([publicData<List>("catalog/products?" + query), publicData<Category[]>("catalog/categories")]);
  const heading = categories?.find(row => row.slug === current);
  function href(next: number) {
    const params = new URLSearchParams(query);
    params.set("page", String(next));
    return "/shop?" + params;
  }
  return <section className="section shell flow shop-page"><p className="eyebrow">THE SNACK CUPBOARD</p><h1>{heading?.name || (category === "aloo-papad" ? "Aloo Papad" : category === "potato-chips" ? "Potato Chips" : "Shop all snacks")}</h1>{heading?.description && <p>{heading.description}</p>}
    <form className="filters" id="search" action="/shop"><label>Search snacks<input name="q" type="search" defaultValue={q} placeholder="Search papad or chips"/></label><label>Collection<select name="category" defaultValue={current}><option value="">All collections</option>{categories?.map(row => <option value={row.slug} key={row.id}>{row.name}</option>)}</select></label><label>Sort by<select name="sort" defaultValue={sort}><option value="new">Newest first</option><option value="name">Name A–Z</option></select></label><button className="button">Apply</button></form>
    {data ? data.items.length ? <><p className="muted">{data.total} {data.total === 1 ? "snack" : "snacks"}</p><div className="catalog-results" key={query.toString()}><ProductGrid products={data.items}/></div></> : <p className="card">No snacks match those filters. <Link href="/shop" className="text-link">Clear filters</Link></p> : <p className="card">The catalog is temporarily unavailable. Please visit again shortly.</p>}
    {data && <nav className="pager" aria-label="Catalog pages">{page > 1 && <Link className="text-link" href={href(page - 1)}>Previous</Link>}{page * data.pageSize < data.total && <Link className="text-link" href={href(page + 1)}>Next page</Link>}</nav>}
  </section>;
}
