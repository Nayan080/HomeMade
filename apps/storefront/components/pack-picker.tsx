"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ApiError, api, rupees, type Product } from "../lib/api";
import { Photo } from "./catalog";

export function Gallery({ images }: { images: Product["images"] }) {
  const [selected, setSelected] = useState(0);
  return <div className="gallery"><div className="product-image">{images[selected] ? <Photo source={images[selected].url} alt={images[selected].alt} priority/> : <span>✦</span>}</div>
    {images.length > 1 && <div className="gallery-strip">{images.map((row, index) => <button key={row.url + index} type="button" aria-label={"View image " + (index + 1)} aria-pressed={selected === index} onClick={() => setSelected(index)}><Photo source={row.url} alt="" sizes="82px"/></button>)}</div>}
  </div>;
}

export function PackPicker({ variants }: { variants: Product["variants"] }) {
  const [variantId, setVariantId] = useState((variants.find(row => row.available) ?? variants[0])?.id);
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState("");
  const [signIn, setSignIn] = useState(false);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  const reduceMotion = useReducedMotion();
  const variant = variants.find(row => row.id === variantId);
  if (!variant) return <p className="notice">This product has no packs available.</p>;
  const current = variant;
  async function add(event: React.FormEvent) {
    event.preventDefault();
    setPending(true); setMessage(""); setSignIn(false);
    try {
      const cart = await api<{ quantity: number; variantId: string }[]>("cart");
      const total = (cart.find(row => row.variantId === current.id)?.quantity ?? 0) + quantity;
      if (total > current.available) throw new Error("Your bag already contains the available quantity for this pack.");
      await api("cart", "PUT", { variantId: current.id, quantity: total });
      window.dispatchEvent(new Event("nani-cart"));
      setMessage("Added to your bag.");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setSignIn(true);
      else setMessage((error as Error).message);
    } finally { setPending(false); }
  }
  return <form className="form" method="post" onSubmit={add}>
    <p><strong>{rupees(current.retail)}</strong> {Number(current.mrp) > Number(current.retail) && <><del>{rupees(current.mrp)}</del> <span className="muted">Save {Math.round((1 - Number(current.retail) / Number(current.mrp)) * 100)}%</span></>}</p>
    <label>Pack<select value={current.id} onChange={event => { setVariantId(event.target.value); setQuantity(1); }}>{variants.map(row => <option key={row.id} value={row.id}>{row.label} · {row.grams} g</option>)}</select></label>
    <label>Quantity<input type="number" min="1" max={Math.max(1, current.available)} value={quantity || ""} disabled={!current.available} onChange={event => setQuantity(Number(event.target.value))} required/></label>
    <motion.button whileTap={reduceMotion ? undefined : { scale: 0.98 }} className="button" disabled={!ready || pending || !current.available}>{current.available ? "Add to bag" : "Out of stock"}</motion.button>
    <span role="status">{message} {signIn && <Link href="/login" className="text-link">Sign in to start your bag</Link>} {message === "Added to your bag." && <Link href="/cart" className="text-link">View bag</Link>}</span>
  </form>;
}
