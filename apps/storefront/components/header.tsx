"use client";

import Link from "next/link";
import { Check, ChevronDown, CircleUserRound, Menu, Search, ShoppingBag, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, rupees } from "../lib/api";
import type { CartLine } from "../lib/cart-interaction";
import { Skeleton } from "./skeleton";

const links = [{ url: "/our-story", title: "Our Story" }, { url: "/quality", title: "Our Kitchen" }, { url: "/wholesale", title: "Wholesale" }];
const shopLinks = [{ url: "/shop", title: "Shop all snacks" }, { url: "/collections/aloo-papad", title: "Aloo Papad" }, { url: "/collections/potato-chips", title: "Potato Chips" }, { url: "/collections", title: "All collections" }];

export function Wordmark() {
  return <Link href="/" aria-label="Nani’s Nuskha home" className="wordmark"><span aria-hidden="true" className="brand-mark">✦</span><span>Nani’s <em>Nuskha</em><small>THE TASTE OF HOME</small></span></Link>;
}

function DesktopNav() {
  const [open, setOpen] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!group.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  return <nav className="desktop-nav" aria-label="Main navigation">
    <div className="nav-shop" ref={group} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }} onKeyDown={event => {
      if (open && event.key === "Escape") { event.stopPropagation(); setOpen(false); toggle.current?.focus(); }
    }}>
      <Link href="/shop" className="nav-link">Shop</Link>
      <button type="button" ref={toggle} className="icon-button nav-toggle" aria-label="Shop collections" aria-expanded={open} aria-controls="shop-navigation" onClick={() => setOpen(!open)}><ChevronDown size={15}/></button>
      <div id="shop-navigation" className="nav-popover" data-open={open} inert={!open}>
        {shopLinks.map(link => <Link key={link.url} href={link.url} onClick={() => setOpen(false)}>{link.title}</Link>)}
      </div>
    </div>
    {links.map(link => <Link className="nav-link" key={link.url} href={link.url}>{link.title}</Link>)}
  </nav>;
}

export function Header({ announcement }: { announcement?: string }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "guest" | "error">("loading");
  const [added, setAdded] = useState<{ name: string; key: number }>();
  const sentinel = useRef<HTMLDivElement>(null);
  const request = useRef({ generation: 0 });
  const refresh = useCallback(async () => {
    const id = ++request.current.generation;
    try {
      const data = await api<CartLine[]>("cart");
      if (id !== request.current.generation) return;
      setLines(data);
      setStatus("ready");
    } catch (error) {
      if (id !== request.current.generation) return;
      if (error instanceof ApiError && error.status === 401) {
        setLines([]);
        setStatus("guest");
      } else setStatus("error");
    }
  }, []);
  useEffect(() => {
    const sequence = request.current;
    const change = () => void refresh();
    const add = (event: Event) => setAdded({ name: (event as CustomEvent<string>).detail, key: performance.now() });
    change();
    window.addEventListener("nani-cart", change);
    window.addEventListener("nani-cart-added", add);
    return () => {
      sequence.generation++;
      window.removeEventListener("nani-cart", change);
      window.removeEventListener("nani-cart-added", add);
    };
  }, [refresh]);
  useEffect(() => {
    if (!added) return;
    const timer = window.setTimeout(() => setAdded(undefined), 3400);
    return () => window.clearTimeout(timer);
  }, [added]);
  useEffect(() => {
    const target = sentinel.current;
    if (!target || !("IntersectionObserver" in window)) return;
    const intersection = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting));
    intersection.observe(target);
    return () => intersection.disconnect();
  }, []);

  const count = lines.reduce((sum, row) => sum + row.quantity, 0);
  return <>
    <div ref={sentinel} className="header-sentinel" aria-hidden="true"/>
    <header className="site-header" id="site-top" tabIndex={-1} data-scrolled={scrolled}>
      <div className="announcement">{announcement || "Purane Zamaane Ka Swaad, Aaj Ke Andaaz Mein."}</div>
      <div className="navigation shell">
        <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
          <Dialog.Trigger className="icon-button mobile-menu" aria-label="Open navigation"><Menu size={22}/></Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="menu-overlay"/>
            <Dialog.Content className="menu-sheet" aria-describedby={undefined}>
              <Dialog.Title>Nani’s Nuskha</Dialog.Title>
              <Dialog.Close aria-label="Close navigation" className="icon-button close-menu"><X size={22}/></Dialog.Close>
              <nav aria-label="Mobile navigation">
                {[shopLinks[0], ...links, shopLinks[3]].map(link => <Dialog.Close asChild key={link.url}><Link href={link.url}>{link.title}</Link></Dialog.Close>)}
              </nav>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <Wordmark/>
        <DesktopNav/>
        <nav className="utility" aria-label="Shopping tools">
          <Link href="/shop#search" aria-label="Search"><Search size={21}/></Link>
          <Link href="/account" aria-label="My account"><CircleUserRound size={21}/></Link>
          <Dialog.Root open={bagOpen} onOpenChange={open => { setBagOpen(open); if (open) void refresh(); }}>
            <Dialog.Trigger className="icon-button bag-trigger" data-bag-target aria-label={count ? "Bag, " + count + " items" : "Shopping bag"}>
              <ShoppingBag size={21}/>{count > 0 && <span key={added?.key ?? count} className="bag-count">{count}</span>}
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="menu-overlay"/>
              <Dialog.Content className="bag-sheet">
                <Dialog.Title asChild><h2>Your bag</h2></Dialog.Title>
                <Dialog.Description className="drawer-description">{count ? count + (count === 1 ? " pack in your bag" : " packs in your bag") : "Your snack selection"}</Dialog.Description>
                <Dialog.Close className="icon-button close-menu" aria-label="Close bag"><X size={22}/></Dialog.Close>
                <div className="drawer-cart">
                  {status === "loading" && <Skeleton label="Loading your bag"/>}
                  {status === "guest" && <p><Dialog.Close asChild><Link className="text-link" href="/login">Sign in</Link></Dialog.Close> to see your bag.</p>}
                  {status === "error" && <p role="alert">We couldn’t load your bag. <button className="text-link" onClick={() => void refresh()}>Try again</button></p>}
                  {status === "ready" && !lines.length && <p>Your bag is empty. <Dialog.Close asChild><Link href="/shop" className="text-link">Browse the shop</Link></Dialog.Close></p>}
                  {status === "ready" && lines.length > 0 && <ul>{lines.map(row => <li key={row.id} className="drawer-line"><div><Dialog.Close asChild><Link className="text-link" href={"/products/" + row.variant.product.slug}>{row.variant.product.name}</Link></Dialog.Close><p>{row.variant.label} × {row.quantity}</p></div><strong>{rupees(row.variant.retail)} each</strong></li>)}</ul>}
                </div>
                <div className="drawer-actions">
                  <Dialog.Close asChild><Link className="button outline" href="/cart">View full bag</Link></Dialog.Close>
                  {status === "ready" && count > 0 && <Dialog.Close asChild><Link className="button" href="/checkout">Checkout</Link></Dialog.Close>}
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </nav>
      </div>
    </header>
    {added && <div className="cart-toast" key={added.key} aria-hidden="true" inert><Check size={18}/> {added.name} added to your bag</div>}
  </>;
}
