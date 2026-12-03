import Link from "next/link";
import { Boxes, ClipboardList, Store } from "lucide-react";
import { ClientScope } from "../../components/customer";
import { CollectionGrid } from "../../components/catalog";
import { ContactForm } from "../../components/forms";
import { EditorialMedia, Reveal } from "../../components/motion-system";
import { Photo } from "../../components/photo";
import { WholesaleDesk } from "../../components/wholesale";
import type { Category } from "../../lib/api";
import { publicData } from "../../lib/public-data";

export const metadata = { title: "Wholesale and bulk orders", alternates: { canonical: "/wholesale" } };
const benefits = [
  { Icon: Store, title: "Trade accounts", body: "Apply for access to wholesale pack sizes and pricing." },
  { Icon: Boxes, title: "Bulk quantities", body: "Build a quotation basket to suit your shop or distribution network." },
  { Icon: ClipboardList, title: "Quotation and order", body: "Review an offer before accepting and completing checkout." },
];

export default async function Page() {
  const categories = await publicData<Category[]>("catalog/categories");
  return <>
    <section className="trade-intro">
      <div className="shell trade-intro-grid">
        <div className="flow">
          <p className="eyebrow">TRADE &amp; BULK ORDERS</p><h1>Wholesale with <em>Nani’s.</em></h1>
          <p>Bring traditional Indian snacks to your shop or distribution network. Apply for a trade account to view wholesale pack prices and request a quotation.</p>
          <Link href="#trade-account" className="button hero-action">Go to trade account</Link>
        </div>
        <div className="trade-photo"><EditorialMedia><Photo source="/golden-potato-chips.webp" alt="Golden potato chips served in a brass bowl" priority sizes="(max-width: 700px) 90vw, 44vw"/></EditorialMedia></div>
      </div>
    </section>
    <section className="shell section trade-benefits" aria-label="How wholesale works">
      {benefits.map(({ Icon, title, body }, index) => <Reveal className="trade-benefit" key={title} delay={index * 70}><Icon size={26} aria-hidden="true"/><h2>{title}</h2><p>{body}</p></Reveal>)}
    </section>
    <section className="shell section flow trade-account" id="trade-account"><h2>Trade account</h2><ClientScope><WholesaleDesk/></ClientScope>
      <details className="card editorial-accordion trade-enquiry"><summary>Ask about wholesale</summary><div className="accordion-body"><ContactForm subject="Wholesale enquiry"/></div></details>
    </section>
    <section className="shell section collection-section"><Reveal className="section-head"><h2>Explore the <em>snacks.</em></h2></Reveal><CollectionGrid categories={categories}/></section>
  </>;
}
