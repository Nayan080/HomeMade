"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { LazyMotion, MotionConfig } from "motion/react";

const motionEase = [0.22, 1, 0.36, 1] as const;
const loadMotion = () => import("./motion-features").then(module => module.default);

export function MotionDefaults({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user" transition={{ duration: 0.32, ease: motionEase }}><LazyMotion features={loadMotion} strict>{children}</LazyMotion></MotionConfig>;
}

let observer: IntersectionObserver | undefined;
function register(element: HTMLElement) {
  const bottom = element.getBoundingClientRect().top;
  if (!("IntersectionObserver" in window) || bottom < window.innerHeight + 8) return;
  observer ??= new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      (entry.target as HTMLElement).dataset.revealState = "visible";
      observer?.unobserve(entry.target);
    }
  }, { rootMargin: "0px 0px -24px", threshold: 0 });
  element.dataset.revealState = "pending";
  observer.observe(element);
}

type RevealProps = { children: ReactNode; className?: string; delay?: number; mask?: boolean; as?: "div" | "article" | "section" };
export function Reveal({ children, className = "", delay = 0, mask, as: Element = "div" }: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  const setElement = useCallback((element: HTMLElement | null) => { ref.current = element; }, []);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    register(element);
    return () => observer?.unobserve(element);
  }, []);
  return <Element ref={setElement} data-reveal={mask ? "mask" : "rise"} className={className} style={{ "--reveal-delay": delay + "ms" } as CSSProperties}>{children}</Element>;
}

export function EditorialMedia({ children }: { children: ReactNode }) {
  return <div className="media-viewport"><div className="media-layer">{children}</div></div>;
}

export function MagneticLink({ children, href, className }: { children: ReactNode; href: string; className?: string }) {
  const bounds = useRef<DOMRect | null>(null);
  return <Link className={className} href={href}
    onPointerEnter={event => {
      if (event.pointerType === "mouse" && window.matchMedia("(prefers-reduced-motion: no-preference)").matches) bounds.current = event.currentTarget.getBoundingClientRect();
    }}
    onPointerMove={event => {
      const rect = bounds.current;
      if (!rect) return;
      event.currentTarget.style.setProperty("--magnet-x", (event.clientX - rect.left - rect.width / 2) * 0.10 + "px");
      event.currentTarget.style.setProperty("--magnet-y", (event.clientY - rect.top - rect.height / 2) * 0.15 + "px");
    }}
    onPointerLeave={event => {
      bounds.current = null;
      event.currentTarget.style.removeProperty("--magnet-x");
      event.currentTarget.style.removeProperty("--magnet-y");
    }}><span className="magnet-label">{children}</span></Link>;
}

export function BackToTop() {
  return <button type="button" className="back-to-top" onClick={() => {
    const header = document.getElementById("site-top");
    header?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }}>Back to top <span aria-hidden="true">↑</span></button>;
}
