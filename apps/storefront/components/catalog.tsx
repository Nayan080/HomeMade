import Link from "next/link";
import Image from "next/image";
import { type Category, type Product, rupees } from "../lib/api";

export function Photo({ source, alt, priority = false, sizes = "(max-width: 700px) 100vw, 50vw", position }: { source: string; alt: string; priority?: boolean; sizes?: string; position?: string }) {
  return <Image src={source} alt={alt} fill priority={priority} sizes={sizes} unoptimized={!source.startsWith("/")} style={{ objectPosition: position }}/>;
}
export const collections = [
  { slug: "aloo-papad", name: "Aloo Papad", description: "A delicate, familiar crunch.", imageUrl: "/heritage-snacks.webp", position: "28% 75%" },
  { slug: "potato-chips", name: "Potato Chips", description: "Golden slices for every chai break.", imageUrl: "/heritage-snacks.webp", position: "100% 5%" },
];
export function CollectionGrid({ categories }: { categories?: Category[] | null }) {
  const rows = categories?.length ? categories : collections;
  return <div className="collections-grid">{rows.map(category => {
    const fallback = collections.find(row => row.slug === category.slug);
    const source = category.imageUrl || fallback?.imageUrl;
    return <Link className="collection-card" href={"/collections/" + category.slug} key={category.slug}>
      <div className={"collection-image collection-" + category.slug}>{source && <Photo source={source} alt="" position={fallback?.position}/>}</div>
      <div className="collection-copy"><h3>{category.name}</h3><p>{category.description}</p><span className="text-link">Explore collection</span></div>
    </Link>;
  })}</div>;
}
export function ProductGrid({ products }: { products: Product[] }) {
  return <div className="product-grid">{products.map(product => {
    const first = product.variants.find(variant => variant.available > 0) ?? product.variants[0];
    return <article className="product" key={product.id}><Link href={"/products/" + product.slug}>
      <div className="product-image">{product.images[0] ? <Photo source={product.images[0].url} alt={product.images[0].alt} sizes="(max-width: 700px) 50vw, 30vw"/> : <span>✦</span>}</div>
      <p className="eyebrow">{product.category.name}</p><h3>{product.name}</h3>
      {first && <p>{rupees(first.retail)} {Number(first.mrp) > Number(first.retail) && <del>{rupees(first.mrp)}</del>} <span className="muted">· {first.grams} g</span></p>}
      {!product.variants.some(variant => variant.available > 0) && <p className="muted">Currently out of stock</p>}
    </Link></article>;
  })}</div>;
}
