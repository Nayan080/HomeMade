"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { Check, Minus, Plus } from "lucide-react";
import { ApiError, api, rupees, type Product } from "../lib/api";
import { announceCartAdd } from "../lib/cart-interaction";
import { Photo } from "./photo";

export function Gallery({ images, priority = true }: { images: Product["images"]; priority?: boolean }) {
  const [selected, setSelected] = useState(0);
  const reduce = useReducedMotion();
  const current = images[selected] ?? images[0];
  return <div className="gallery"><div className="product-image gallery-main">
    {current ? <AnimatePresence initial={false}><m.div className="gallery-layer" key={selected}
      initial={{ opacity: reduce ? 1 : .4, scale: reduce ? 1 : 1.025 }} animate={{ opacity: 1, scale: 1 }} exit={reduce ? undefined : { opacity: 0 }}
      transition={{ duration: reduce ? 0 : 0.34 }}><Photo source={current.url} alt={current.alt} priority={priority && selected === 0}/></m.div></AnimatePresence>
      : <span aria-hidden="true">✦</span>}
    {images.length > 1 && <span className="gallery-index" aria-hidden="true">{selected + 1} / {images.length}</span>}
  </div>
  {images.length > 1 && <div className="gallery-strip" aria-label="Product images">{images.map((row, index) => <button key={row.url + index} type="button" aria-label={"View image " + (index + 1)} aria-pressed={selected === index} onClick={() => setSelected(index)}><Photo source={row.url} alt="" sizes="82px"/></button>)}</div>}
  </div>;
}

export function PackPicker({ variants, productName, image }: { variants: Product["variants"]; productName: string; image?: string }) {
  const quantityId = useId();
  const [variantId, setVariantId] = useState((variants.find(row => row.available) ?? variants[0])?.id);
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState("");
  const [signIn, setSignIn] = useState(false);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  const reduceMotion = useReducedMotion();
  const current = variants.find(row => row.id === variantId);
  if (!current) return <p className="notice">This product has no packs available.</p>;
  const pack = current;
  const maximum = Math.max(1, current.available);
  const discounted = Number(pack.mrp) > Number(pack.retail);
  const success = message === "Added to your bag.";
  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setPending(true); setMessage(""); setSignIn(false);
    try {
      const cart = await api<{ quantity: number; variantId: string }[]>("cart");
      const total = (cart.find(row => row.variantId === pack.id)?.quantity ?? 0) + quantity;
      if (total > pack.available) throw new Error("Your bag already contains the available quantity for this pack.");
      await api("cart", "PUT", { variantId: pack.id, quantity: total });
      announceCartAdd(productName, form, image);
      setMessage("Added to your bag.");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setSignIn(true);
      else setMessage((error as Error).message);
    } finally { setPending(false); }
  }
  return <form className="form pack-picker" method="post" onSubmit={add} aria-busy={pending}>
    <m.p key={pack.id} className="pack-price" initial={reduceMotion ? false : { opacity: 0.55, y: 4 }} animate={{ opacity: 1, y: 0 }}>
      <strong>{rupees(pack.retail)}</strong>{discounted && <><del>{rupees(pack.mrp)}</del><span className="savings">Save {Math.round((1 - Number(pack.retail) / Number(pack.mrp)) * 100)}%</span></>}
    </m.p>
    <div className="pack-options"><label>Pack<select value={pack.id} disabled={pending} onChange={event => { setVariantId(event.target.value); setQuantity(1); setMessage(""); }}>{variants.map(row => <option key={row.id} value={row.id}>{row.label} · {row.grams} g</option>)}</select></label>
      <div><label htmlFor={quantityId}>Quantity</label><div className="quantity-control">
        <button type="button" className="icon-button" aria-label="Decrease quantity" disabled={pending || quantity <= 1 || !pack.available} onClick={() => setQuantity(Math.max(1, quantity - 1))}><Minus size={16}/></button>
        <input id={quantityId} type="number" min="1" max={maximum} value={quantity || ""} disabled={!pack.available || pending} onChange={event => setQuantity(Number(event.target.value))} required/>
        <button type="button" className="icon-button" aria-label="Increase quantity" disabled={pending || quantity >= maximum || !pack.available} onClick={() => setQuantity(Math.min(maximum, quantity + 1))}><Plus size={16}/></button>
      </div></div>
    </div>
    <p className="stock-label" key={"stock-" + pack.id} data-stock={Boolean(pack.available)}><span aria-hidden="true"/>{pack.available ? "In stock" : "Out of stock"}</p>
    <m.button whileTap={reduceMotion ? undefined : { scale: 0.98 }} className="button" disabled={!ready || pending || !pack.available}>{pack.available ? pending ? "Adding…" : "Add to bag" : "Out of stock"}</m.button>
    <span className="form-feedback" role="status">{success && <Check aria-hidden="true" size={16}/>} {message} {signIn && <Link href="/login" className="text-link">Sign in to start your bag</Link>} {success && <Link href="/cart" className="text-link">View bag</Link>}</span>
  </form>;
}
