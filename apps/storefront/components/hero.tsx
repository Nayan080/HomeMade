import type { CSSProperties } from "react";
import { ChevronsDown, Sparkle } from "lucide-react";
import type { HomeContent } from "../lib/api";
import { EditorialMedia, MagneticLink } from "./motion-system";
import { Photo } from "./photo";

const headline = ["The crunch", "you grew", "up with."];

export function Hero({ banner, tagline }: { banner?: HomeContent["banners"][number]; tagline: string }) {
  return <section className="hero editorial-hero" aria-labelledby="hero-heading">
    <div className="hero-pattern" aria-hidden="true"/>
    <div className="shell editorial-hero-grid">
      <div className="editorial-hero-copy">
        <p className="eyebrow hero-intro"><Sparkle size={15} aria-hidden="true"/> NANI’S NUSKHA</p>
        <h1 id="hero-heading" aria-label={banner?.title || "The crunch you grew up with."}>
          {(banner ? [banner.title] : headline).map((line, lineIndex) => <span className="headline-line" key={line} aria-hidden="true">
            {line.split(/\s+/).map((word, wordIndex) => <span className="headline-word" key={wordIndex} style={{ "--word-delay": (lineIndex * 95 + wordIndex * 56) + "ms" } as CSSProperties}>{word}</span>)}
          </span>)}
        </h1>
        <p className="hero-description">{banner?.body || "Traditional aloo papad and golden potato chips, inspired by the flavours we grew up with."}</p>
        <div className="hero-links"><MagneticLink className="button hero-action" href={banner?.link || "/shop"}>Shop the snacks</MagneticLink><a className="hero-scroll" href="#collections"><ChevronsDown size={17} aria-hidden="true"/> Explore collections</a></div>
      </div>
      <figure className="editorial-hero-photo">
        <div className="hero-photo-arch">
          <EditorialMedia><Photo source={banner?.imageUrl || "/heritage-snacks.webp"} alt="Aloo papad and golden potato chips served in traditional dishes" priority sizes="(max-width: 760px) 92vw, 51vw"/></EditorialMedia>
        </div>
        <span className="hero-star" aria-hidden="true">✦</span>
        <span className="hero-photo-tag">Serving inspiration</span>
      </figure>
    </div>
    <div className="shell hero-bottom"><span className="hero-ornament" aria-hidden="true">✦</span><p>{tagline}</p><span className="hero-ornament" aria-hidden="true">✦</span></div>
  </section>;
}
