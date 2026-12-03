"use client";

import Link from "next/link";
import { CircleUserRound, Menu, Search, ShoppingBag, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState } from "react";
import { api } from "../lib/api";

const links = [{ url: "/shop", title: "Shop" }, { url: "/our-story", title: "Our Story" }, { url: "/quality", title: "Our Kitchen" }, { url: "/wholesale", title: "Wholesale" }];
export function Wordmark() {
  return <Link href="/" aria-label="Nani’s Nuskha home" className="wordmark"><span aria-hidden="true" className="brand-mark">✦</span><span>Nani’s <em>Nuskha</em><small>THE TASTE OF HOME</small></span></Link>;
}
export function Header({ announcement }: { announcement?: string }) {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const update = () => { void api<{ quantity: number }[]>("cart").then(rows => setCount(rows.reduce((sum,row) => sum + row.quantity,0))).catch(() => setCount(0)); };
    update();
    window.addEventListener("nani-cart", update);
    return () => window.removeEventListener("nani-cart", update);
  }, []);
  return <header><div className="announcement">{announcement || "Purane Zamaane Ka Swaad, Aaj Ke Andaaz Mein."}</div><div className="navigation shell">
    <Dialog.Root open={open} onOpenChange={setOpen}><Dialog.Trigger className="icon-button mobile-menu" aria-label="Open navigation"><Menu size={22}/></Dialog.Trigger><Dialog.Portal><Dialog.Overlay className="menu-overlay"/><Dialog.Content className="menu-sheet"><Dialog.Title>Nani’s Nuskha</Dialog.Title><Dialog.Close aria-label="Close navigation" className="icon-button close-menu"><X/></Dialog.Close><nav>{links.map(link => <Link key={link.url} href={link.url} onClick={() => setOpen(false)}>{link.title}</Link>)}</nav></Dialog.Content></Dialog.Portal></Dialog.Root>
    <Wordmark/><nav className="desktop-nav" aria-label="Main navigation">{links.map(link => <Link key={link.url} href={link.url}>{link.title}</Link>)}</nav>
    <nav className="utility" aria-label="Shopping tools"><Link href="/shop#search" aria-label="Search"><Search size={21}/></Link><Link href="/account" aria-label="My account"><CircleUserRound size={21}/></Link><Link href="/cart" aria-label={count ? "Bag, " + count + " items" : "Shopping bag"}><ShoppingBag size={21}/>{count > 0 && <span className="bag-count">{count}</span>}</Link></nav>
  </div></header>;
}
