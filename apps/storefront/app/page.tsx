import Link from "next/link";
import { CookingPot, HandHeart, Leaf } from "lucide-react";
import { CollectionGrid, Photo, ProductGrid } from "../components/catalog";
import { Newsletter } from "../components/forms";
import { type Category, type HomeContent, type List, publicData } from "../lib/api";

export default async function Home() {
  const [content, list, categories] = await Promise.all([
    publicData<HomeContent>("content/home"), publicData<List>("catalog/products?featured=true"), publicData<Category[]>("catalog/categories"),
  ]);
  const hero = content?.banners.find(banner => banner.slot === "hero");
  const story = content?.banners.find(banner => banner.slot === "story");
  const wholesale = content?.banners.find(banner => banner.slot === "wholesale");
  return <>
    <section className="hero"><div className="shell hero-grid"><div className="hero-copy">
      <p className="eyebrow"><span aria-hidden="true">✦</span> FROM NANI’S KITCHEN</p>
      <h1>{hero ? hero.title : <>The taste<br/>you <em>grew up</em><br/>{" "}with.</>}</h1>
      <p>{hero?.body || "Traditional Indian snacks inspired by family recipes. From the first crackle of aloo papad to the last golden chip."}</p>
      <Link className="button" href={hero?.link || "/shop"}>Shop the snacks</Link>
    </div><figure className="hero-photo"><Photo source={hero?.imageUrl || "/heritage-snacks.webp"} alt="A serving of aloo papad and golden potato chips" priority sizes="(max-width: 760px) 92vw, 54vw"/><figcaption>Serving inspiration</figcaption></figure></div></section>
    <div className="values-strip"><div className="shell"><span><HandHeart/>Family recipe inspiration</span><span><CookingPot/>Made in our own kitchen</span><span><Leaf/>Traditional Indian snacks</span></div></div>
    <section className="section shell"><div className="section-head"><div><p className="eyebrow">THE SNACK CUPBOARD</p><h2>Find your <em>favourite.</em></h2></div><Link className="text-link" href="/shop">Shop all snacks</Link></div><CollectionGrid categories={categories}/></section>
    {Boolean(list?.items.length) && <section className="section shell"><div className="section-head"><div><p className="eyebrow">FROM THE SHOP</p><h2>Featured <em>snacks.</em></h2></div><Link href="/shop" className="text-link">View the shop</Link></div><ProductGrid products={list!.items}/></section>}
    <section className="story-band"><div className="shell story-inner"><div className="story-decoration" aria-hidden="true"><span>✦</span></div><div><p className="eyebrow">OUR STORY</p><h2>{story?.title || "A little closer to home."}</h2><p>{story?.body || "Nani’s Nuskha began with a simple idea. The snacks we remember from home deserve a place at today’s table, too."}</p><Link className="text-link" href={story?.link || "/our-story"}>Read our story</Link><span className="link-separator">/</span><Link className="text-link" href="/quality">Visit our kitchen</Link></div></div></section>
    {Boolean(content?.testimonials.length) && <section className="section shell"><p className="eyebrow">CUSTOMER STORIES</p><h2>Around the table</h2><div className="product-grid">{content!.testimonials.map(row => <figure className="card quote" key={row.id}><blockquote>“{row.body}”</blockquote><figcaption>{row.name}</figcaption></figure>)}</div></section>}
    <section className="section shell wholesale-banner"><div><p className="eyebrow">FOR SHOPS &amp; DISTRIBUTORS</p><h2>{wholesale?.title || "Good snacks are for sharing."}</h2><p>{wholesale?.body || "Stock Nani’s Nuskha in your shop or enquire about a bulk order."}</p></div><Link href={wholesale?.link || "/wholesale"} className="button outline">Explore wholesale</Link></section>
    <section className="newsletter"><div className="shell newsletter-inner"><div><p className="eyebrow">POST FROM NANI’S</p><h2>Pull up a chair.</h2><p>Hear about new snacks and news from our kitchen.</p></div><Newsletter/></div></section>
  </>;
}
