"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";

export function Carousel({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const [limits, setLimits] = useState({ previous: false, next: false });
  const update = useCallback(() => {
    const node = viewport.current;
    if (!node) return;
    const previous = node.scrollLeft > 2;
    const next = node.scrollLeft + node.clientWidth < node.scrollWidth - 2;
    setLimits(state => state.previous === previous && state.next === next ? state : { previous, next });
  }, []);
  useEffect(() => {
    const node = viewport.current;
    if (!node) return;
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [update]);
  function move(direction: number) {
    const node = viewport.current;
    if (!node) return;
    const track = node.firstElementChild;
    const card = track?.firstElementChild;
    const gap = track ? parseFloat(getComputedStyle(track).columnGap) || 0 : 0;
    node.scrollBy({ left: direction * ((card?.getBoundingClientRect().width ?? node.clientWidth) + gap), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  return <section className="related-carousel" aria-labelledby={id + "-heading"}>
    <div className="section-head editorial-heading">
      <h2 id={id + "-heading"}>{title}</h2>
      <div className="carousel-controls"><button type="button" className="button outline" disabled={!limits.previous} aria-controls={id} onClick={() => move(-1)}>Previous</button>
        <button type="button" className="button outline" disabled={!limits.next} aria-controls={id} onClick={() => move(1)}>Next</button></div>
    </div>
    <div className="carousel-viewport" id={id} onScroll={update} tabIndex={0} aria-label={title}>{children}</div>
  </section>;
}
