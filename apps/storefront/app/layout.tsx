import type { Metadata } from "next";
import Link from "next/link";
import { Header, Wordmark } from "../components/header";
import type { HomeContent } from "../lib/api";
import { publicData } from "../lib/public-data";
import { Instagram } from "lucide-react";
import { BackToTop, MotionDefaults, Reveal } from "../components/motion-system";
import "./globals.css";
import "./experience.css";
import "./interactions.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: { default: "Nani’s Nuskha | The Taste of Home", template: "%s | Nani’s Nuskha" },
  description: "Traditional Indian snacks inspired by family recipes. Explore Aloo Papad and golden potato chips.",
  openGraph: { type: "website", siteName: "Nani’s Nuskha", images: ["/heritage-snacks.webp"] },
};

export default async function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  const content = await publicData<HomeContent>("content/home");
  const info = content?.settings;
  const footer = content?.banners.find(banner => banner.slot === "footer");
  return <html lang="en-IN"><body><a className="skip" href="#main">Skip to content</a>
    <Header announcement={content?.banners.find(banner => banner.slot === "announcement")?.title}/>
    {info?.maintenance && <div className="notice">The shop is open for browsing. Checkout is temporarily paused.</div>}
    <MotionDefaults><main id="main">{children}</main></MotionDefaults>
    <footer className="footer editorial-footer"><Reveal className="shell footer-feature"><p>Traditional snacks for <em>today’s table.</em></p><BackToTop/></Reveal><div className="shell footer-grid"><div className="footer-brand"><Wordmark/><p>{footer?.body || "Purane Zamaane Ka Swaad, Aaj Ke Andaaz Mein."}</p></div>
      <div><h3>Explore</h3><Link href="/shop">Shop all</Link><Link href="/our-story">Our story</Link><Link href="/quality">Our kitchen</Link><Link href="/wholesale">Wholesale</Link></div>
      <div><h3>Here to help</h3><Link href="/contact">Contact</Link><Link href="/faq">FAQ</Link><Link href="/shipping-policy">Shipping</Link><Link href="/refund-policy">Returns &amp; cancellations</Link></div>
      <div><h3>Information</h3><Link href="/about">About us</Link><Link href="/privacy-policy">Privacy policy</Link><Link href="/terms">Terms &amp; conditions</Link>{info?.instagram && <a className="footer-social" href={info.instagram}><Instagram size={17} aria-hidden="true"/> Instagram</a>}{info?.contactEmail && <a href={"mailto:" + info.contactEmail}>{info.contactEmail}</a>}</div>
    </div><div className="shell footer-base"><span>© {new Date().getFullYear()} Nani’s Nuskha</span>{info?.fssai && <span>FSSAI {info.fssai}</span>}<span>Made for the Indian table.</span></div></footer>
  </body></html>;
}
