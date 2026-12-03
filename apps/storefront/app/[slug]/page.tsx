import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContactForm } from "../../components/forms";
import { Reveal } from "../../components/motion-system";
import { Photo } from "../../components/photo";
import type { HomeContent } from "../../lib/api";
import { publicData } from "../../lib/public-data";

type Props = { params: Promise<{ slug: string }> };
type ContentPage = { title: string; body: string; seoTitle?: string; seoDescription?: string };
const defaults: Record<string, [string, string]> = {
  about: ["About Nani’s Nuskha", "Nani’s Nuskha is a traditional Indian snack brand inspired by family recipes and the flavours we grew up with. We make aloo papad and potato chips in our own kitchen."],
  "our-story": ["A taste of home", "Some flavours take you straight back to the family table. Nani’s Nuskha brings those memories into the present with traditional Indian snacks made to be shared."],
  quality: ["Our kitchen and quality", "We make our snacks in our own kitchen. From ingredient receipts to finished stock, our team records the lots used, checks each production batch and approves it before it can be sold."],
  faq: ["Frequently asked questions", ""],
  contact: ["Contact us", "For questions about an order, include the order number in your message."],
  "privacy-policy": ["Privacy policy", ""],
  terms: ["Terms and conditions", ""],
  "shipping-policy": ["Shipping policy", ""],
  "refund-policy": ["Cancellation and refund policy", ""],
};
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = (await params).slug;
  const page = await publicData<ContentPage>("content/pages/" + encodeURIComponent(slug));
  return { title: page?.seoTitle || page?.title || defaults[slug]?.[0] || "Page", description: page?.seoDescription, alternates: { canonical: "/" + slug } };
}
export default async function Page({ params }: Props) {
  const slug = (await params).slug;
  const [page, home] = await Promise.all([publicData<ContentPage>("content/pages/" + encodeURIComponent(slug)), publicData<HomeContent>("content/home")]);
  if (!page && !Object.hasOwn(defaults, slug)) notFound();
  const [title, body] = defaults[slug] || ["", ""];
  const editorial = ["about","our-story","quality"].includes(slug);
  return <section className={"shell section flow content-page" + (editorial ? " content-editorial" : " narrow")}><Reveal className="content-heading"><p className="eyebrow">NANI’S NUSKHA</p><h1>{page?.title || title}</h1></Reveal>
    {editorial && <Reveal mask className="content-photo"><Photo source="/family-recipes.webp" alt="An illustration of papad being arranged by hand on a woven tray"/><span>Illustrative scene</span></Reveal>}
    {(page?.body || body) && <Reveal className="article-body">{page?.body || body}</Reveal>}
    {!page && ["terms", "privacy-policy", "shipping-policy", "refund-policy"].includes(slug) && <p className="notice">This policy has not been published yet. <Link className="text-link" href="/contact">Contact us</Link> for details.</p>}
    {slug === "faq" && (home?.faqs.length ? <div className="row-list">{home.faqs.map(row => <details className="card editorial-accordion" key={row.id}><summary>{row.question}</summary><div className="accordion-body"><p>{row.answer}</p></div></details>)}</div> : <Link className="text-link" href="/contact">Ask us a question</Link>)}
    {slug === "contact" && <>{home?.settings.contactEmail && <a className="text-link" href={"mailto:" + home.settings.contactEmail}>{home.settings.contactEmail}</a>}<ContactForm/></>}
    {["about","our-story","quality"].includes(slug) && <Link className="button" href="/shop">Explore the snacks</Link>}
  </section>;
}
