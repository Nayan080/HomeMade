import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Gallery, PackPicker } from "../../../components/pack-picker";
import { ProductGrid } from "../../../components/catalog";
import { Carousel } from "../../../components/carousel";
import { Reveal } from "../../../components/motion-system";
import type { List, Product } from "../../../lib/api";
import { publicData } from "../../../lib/public-data";

type Props = { params: Promise<{ slug: string }> };
const load = (slug: string) => publicData<Product>("catalog/products/" + encodeURIComponent(slug));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = (await params).slug;
  const product = await load(slug);
  if (!product) return { title: "Snack unavailable" };
  return { title: product.seoTitle || product.name, description: product.seoDescription || product.description, alternates: { canonical: "/products/" + slug }, openGraph: { images: product.images.map(image => image.url) } };
}
export default async function Page({ params }: Props) {
  const product = await load((await params).slug);
  if (!product) notFound();
  const related = (await publicData<List>("catalog/products?category=" + product.category.slug))?.items.filter(row => row.id !== product.id).slice(0, 3) ?? [];
  const base = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const structured = { "@context": "https://schema.org", "@type": "Product", name: product.name, description: product.description, image: product.images.map(row => new URL(row.url, base).href), brand: { "@type": "Brand", name: "Nani’s Nuskha" }, offers: product.variants.map(row => ({ "@type": "Offer", priceCurrency: "INR", price: row.retail, sku: row.sku, availability: "https://schema.org/" + (row.available ? "InStock" : "OutOfStock") })) };
  return <section className="section shell flow product-detail"><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, "\\u003c") }}/>
    <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/shop">Shop</Link> / <Link href={"/collections/" + product.category.slug}>{product.category.name}</Link> / {product.name}</nav>
    <div className="detail-grid editorial-detail-grid">
      <Gallery images={product.images}/>
      <div className="flow product-detail-copy"><p className="eyebrow">{product.category.name}</p><h1>{product.name}</h1><p>{product.description}</p><PackPicker variants={product.variants} productName={product.name} image={product.images[0]?.url}/></div>
    </div>
    <Reveal className="product-facts flow"><h2>What’s in the pack</h2>
      <Facts title="Ingredients & nutrition" items={[["Ingredients", product.ingredients], ["Allergens", product.allergens], ["Nutrition", product.nutrition]]} open/>
      <Facts title="Storage & shelf life" items={[["Storage", product.storage], ["Shelf life", product.shelfDays + " days"]]} open={!product.ingredients && !product.allergens && !product.nutrition}/>
      <Facts title="Manufacturing & pack details" items={[["Manufacturing", product.manufacturing], ...product.attributes.map(row => [row.name, row.value] as [string, string])]}/>
    </Reveal>
    {related.length > 0 && <Reveal><Carousel title="More from this collection"><ProductGrid products={related} carousel/></Carousel></Reveal>}
  </section>;
}
function Facts({ title, items, open }: { title: string; items: [string, string][]; open?: boolean }) {
  const facts = items.filter(([, value]) => value);
  if (!facts.length) return null;
  return <details className="card editorial-accordion" open={open}><summary>{title}</summary><div className="accordion-body"><dl className="facts">
    {facts.map(([label, value], index) => <Fact key={label + index} label={label} value={value}/>)}
  </dl></div></details>;
}
function Fact({ label, value }: { label: string; value: string }) { return <><dt>{label}</dt><dd>{value}</dd></>; }
