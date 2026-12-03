import Link from "next/link";
import { type Category, type Product, rupees } from "../lib/api";
import { Photo } from "./photo";
import { QuickView } from "./quick-view";
import { Reveal } from "./motion-system";

export const collections = [
  { slug: "aloo-papad", name: "Aloo Papad", description: "A delicate, familiar crunch.", imageUrl: "/heritage-snacks.webp", position: "30% 78%" },
  { slug: "potato-chips", name: "Potato Chips", description: "Golden slices for every chai break.", imageUrl: "/golden-potato-chips.webp", position: "50% 52%" },
];

export function CollectionGrid({ categories }: { categories?: Category[] | null }) {
  const rows = categories?.length ? categories : collections;
  return <div className="collections-grid editorial-collections">{rows.map((category, index) => {
    const fallback = collections.find(row => row.slug === category.slug);
    const source = category.imageUrl || fallback?.imageUrl;
    return <Reveal key={category.slug} mask delay={(index % 2) * 100}>
      <Link className="collection-card editorial-collection-card" href={"/collections/" + category.slug}>
        <div className="collection-image">{source && <Photo source={source} alt="" position={category.imageUrl && category.imageUrl !== fallback?.imageUrl ? undefined : fallback?.position}/>}</div>
        <div className="collection-copy"><div><h3>{category.name}</h3><p>{category.description}</p></div><span className="text-link">Explore collection</span></div>
      </Link>
    </Reveal>;
  })}</div>;
}

function ProductCard({ product, index }: { product: Product; index: number }) {
  const first = product.variants.find(variant => variant.available > 0) ?? product.variants[0];
  return <Reveal as="article" className="product editorial-product" delay={(index % 3) * 65}>
    <Link href={"/products/" + product.slug} className="product-card-link">
      <div className="product-image">{product.images[0] ? <Photo source={product.images[0].url} alt={product.images[0].alt} sizes="(max-width: 700px) 50vw, 32vw"/> : <span aria-hidden="true">✦</span>}</div>
      <div className="product-card-info">
        <p className="eyebrow">{product.category.name}</p><h3>{product.name}</h3>
        {first && <p className="product-card-price">{rupees(first.retail)} {Number(first.mrp) > Number(first.retail) && <del>{rupees(first.mrp)}</del>} <span className="muted">· {first.grams} g</span></p>}
        {!product.variants.some(variant => variant.available > 0) && <p className="muted">Currently out of stock</p>}
      </div>
    </Link>
    <QuickView product={{ name: product.name, slug: product.slug, description: product.description, categoryName: product.category.name, images: product.images, variants: product.variants }}/>
  </Reveal>;
}

export function ProductGrid({ products, carousel = false }: { products: Product[]; carousel?: boolean }) {
  return <div className={"product-grid editorial-products" + (carousel ? " product-carousel-track" : "")}>
    {products.map((product, index) => <ProductCard key={product.id} product={product} index={index}/>)}
  </div>;
}
