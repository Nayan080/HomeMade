import Link from "next/link";
import { CookingPot, HandHeart, Leaf } from "lucide-react";
import { CollectionGrid, ProductGrid } from "../components/catalog";
import { Newsletter } from "../components/forms";
import { Hero } from "../components/hero";
import { EditorialMedia, Reveal } from "../components/motion-system";
import { Photo } from "../components/photo";
import type { Category, HomeContent, List } from "../lib/api";
import { publicData } from "../lib/public-data";

const values = [
  { title: "Inspired by family recipes", Icon: HandHeart },
  { title: "Made in our own kitchen", Icon: CookingPot },
  { title: "Traditional Indian snacks", Icon: Leaf },
];

export default async function Home() {
  const [content, list, categories] = await Promise.all([
    publicData<HomeContent>("content/home"),
    publicData<List>("catalog/products?featured=true"),
    publicData<Category[]>("catalog/categories"),
  ]);
  const hero = content?.banners.find(banner => banner.slot === "hero");
  const story = content?.banners.find(banner => banner.slot === "story");
  const wholesale = content?.banners.find(banner => banner.slot === "wholesale");
  const announcement = content?.banners.find(banner => banner.slot === "announcement")?.title;
  const featured = list?.items ?? [];
  const testimonials = content?.testimonials ?? [];

  return <>
    <Hero banner={hero} tagline={announcement || "Purane Zamaane Ka Swaad, Aaj Ke Andaaz Mein."}/>
    <div className="values-strip editorial-values"><div className="shell">{values.map(({ title, Icon }) => <span key={title}><Icon aria-hidden="true"/>{title}</span>)}</div></div>

    <section className="section shell collection-section" id="collections">
      <Reveal className="section-head editorial-heading"><div><p className="eyebrow">THE SNACK CUPBOARD</p><h2>Find your <em>favourite.</em></h2></div><Link className="text-link" href="/shop">Shop all snacks</Link></Reveal>
      <CollectionGrid categories={categories}/>
    </section>

    <section className="story-band editorial-story">
      <div className="shell editorial-story-grid">
        <Reveal className="story-photo-frame" mask>
          <figure className="editorial-story-photo">
            <EditorialMedia><Photo source={story?.imageUrl || "/family-recipes.webp"} alt={story?.imageUrl ? "From Nani’s kitchen" : "Hands laying out rounds of papad on a woven tray"} sizes="(max-width: 700px) 92vw, 52vw"/></EditorialMedia>
            {!story?.imageUrl && <figcaption>Illustrative scene</figcaption>}
          </figure>
        </Reveal>
        <div className="editorial-story-copy">
          <Reveal><p className="eyebrow"><span aria-hidden="true">✦</span> OUR STORY</p><h2>{story?.title || <>A little closer <em>to home.</em></>}</h2></Reveal>
          <Reveal delay={90}><p>{story?.body || "Nani’s Nuskha began with a simple idea. The snacks we remember from home deserve a place at today’s table, too."}</p></Reveal>
          <Reveal className="editorial-story-links" delay={160}><Link className="text-link" href={story?.link || "/our-story"}>Read our story</Link><Link className="text-link" href="/quality">Visit our kitchen</Link></Reveal>
        </div>
      </div>
    </section>

    {featured.length > 0 && <section className="section shell featured-section">
      <Reveal className="section-head editorial-heading"><div><p className="eyebrow">FROM THE SHOP</p><h2>Featured <em>snacks.</em></h2></div><Link href="/shop" className="text-link">View the shop</Link></Reveal>
      <ProductGrid products={featured}/>
    </section>}

    {testimonials.length > 0 && <section className="section shell">
      <Reveal className="editorial-heading"><p className="eyebrow">CUSTOMER STORIES</p><h2>Around the table</h2></Reveal>
      <div className="product-grid">{testimonials.map((row, index) => <Reveal key={row.id} delay={(index % 3) * 65}><figure className="card quote"><blockquote>“{row.body}”</blockquote><figcaption>{row.name}</figcaption></figure></Reveal>)}</div>
    </section>}

    <section className="shell"><Reveal className="wholesale-banner trade-banner">
      <div><p className="eyebrow">FOR SHOPS &amp; DISTRIBUTORS</p><h2>{wholesale?.title || "Good snacks are for sharing."}</h2><p>{wholesale?.body || "Stock Nani’s Nuskha in your shop or enquire about a bulk order."}</p></div>
      <Link href={wholesale?.link || "/wholesale"} className="button outline">Explore wholesale</Link>
    </Reveal></section>

    <section className="newsletter editorial-newsletter"><Reveal className="shell newsletter-inner">
      <div><p className="eyebrow">POST FROM NANI’S</p><h2>Pull up a <em>chair.</em></h2><p>Hear about new snacks and news from our kitchen.</p></div><Newsletter/>
    </Reveal></section>
  </>;
}
