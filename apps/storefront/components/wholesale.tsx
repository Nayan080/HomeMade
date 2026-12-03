"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError, inIndia, rupees } from "../lib/api";
import { Skeleton } from "./skeleton";

type Pack = { id: string; sku: string; label: string; product: string; price: string; minimum: number };
type Quote = { id: string; status: string; expiresAt?: string; orderId?: string; notes: string; items: { id: string; quantity: number; price: string; variant: { label: string; product: { name: string } } }[] };
export function WholesaleDesk() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const profile = useQuery({ queryKey: ["trade-profile"], queryFn: () => api<{ businessName: string; status: string; term?: { name: string } } | null>("wholesale/profile") });
  const approved = profile.data?.status === "APPROVED";
  const prices = useQuery({ queryKey: ["trade-prices", page, search], queryFn: () => api<Pack[]>("wholesale/prices?" + new URLSearchParams({ page: String(page), q: search })), enabled: approved });
  const quotes = useQuery({ queryKey: ["trade-quotes"], queryFn: () => api<Quote[]>("wholesale/quotes"), enabled: approved });
  const basket = useQuery({ queryKey: ["trade-basket"], queryFn: () => api<{ pack: Pack & { active: boolean }; quantity: number }[]>("wholesale/cart"), enabled: approved });
  const selected = basket.data ?? [];
  async function submit(work: () => Promise<unknown>, done: string) {
    setBusy(true); setMessage("");
    try { await work(); setMessage(done); } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); }
  }
  if (profile.isPending) return <Skeleton label="Loading wholesale account"/>;
  if (profile.error) return profile.error instanceof ApiError && profile.error.status === 401 ? <div className="inline-form"><Link href="/login" className="button">Sign in to apply</Link><Link href="/register" className="button outline">Create an account</Link></div> : <p role="alert">{profile.error.message}</p>;
  return <div className="flow">
    {(!profile.data || profile.data.status === "REJECTED") && <form className="form card" onSubmit={event => {
      event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); if (!data.gstin) delete data.gstin;
      void submit(async () => { await api("wholesale/applications", "POST", data); await profile.refetch(); }, "Application submitted.");
    }}><h2>{profile.data ? "Apply again" : "Apply for wholesale"}</h2><label>Business name<input name="businessName" maxLength={150} required/></label><label>Business address<textarea name="address" minLength={10} required/></label><label>GSTIN, if applicable<input name="gstin" pattern="[A-Za-z0-9]{15}" maxLength={15}/></label><button className="button" disabled={busy}>Submit application</button></form>}
    {profile.data?.status === "PENDING" && <p className="notice">Your application for {profile.data.businessName} is awaiting review.</p>}
    {approved && <><h2>{profile.data?.businessName}</h2>{profile.data?.term && <p>Payment terms · {profile.data.term.name}</p>}
      <form className="inline-form" onSubmit={event => { event.preventDefault(); setSearch(String(new FormData(event.currentTarget).get("q") || "")); setPage(1); }}><label>Search packs <input name="q" type="search"/></label><button className="button outline">Search</button></form>
      {prices.isPending && <Skeleton label="Loading wholesale packs"/>}{prices.error && <p role="alert">{prices.error.message}</p>}
      <div className="row-list">{prices.data?.map(pack => <form className="card row-card" key={pack.id} onSubmit={event => {
        event.preventDefault(); const quantity = Number(new FormData(event.currentTarget).get("quantity"));
        void submit(async () => { await api("wholesale/cart", "PUT", { variantId: pack.id, quantity }); await basket.refetch(); }, "Quotation basket updated.");
      }}><p><strong>{pack.product} · {pack.label}</strong><br/>{rupees(pack.price)} each · Minimum {pack.minimum}</p><div className="inline-form"><label>Qty <input type="number" name="quantity" min={pack.minimum} max={100000} defaultValue={selected.find(row => row.pack.id === pack.id)?.quantity ?? pack.minimum} required/></label><button className="button outline" disabled={busy}>Add packs</button></div></form>)}</div>
      {prices.data?.length === 0 && <p>No wholesale packs on this page.</p>}
      <div className="inline-form">{page > 1 && <button className="button outline" onClick={() => setPage(page - 1)}>Previous</button>}{prices.data?.length === 30 && <button className="button outline" onClick={() => setPage(page + 1)}>Next</button>}</div>
      {basket.error && <p role="alert">{basket.error.message}</p>}
      {selected.length > 0 && <form className="card form" onSubmit={event => {
        event.preventDefault(); const notes = new FormData(event.currentTarget).get("notes");
        void submit(async () => { await api("wholesale/quotes", "POST", { notes }); await basket.refetch(); await quotes.refetch(); }, "Quotation requested.");
      }}><h2>Quotation basket</h2>{selected.map(({ pack, quantity }) => <div className="row-card" key={pack.id}><span>{pack.product} · {pack.label} × {quantity}{!pack.active && " · Unavailable"}</span><button className="button outline" type="button" disabled={busy} onClick={() => void submit(async () => { await api("wholesale/cart", "PUT", { variantId: pack.id, quantity: 0 }); await basket.refetch(); }, "Pack removed.")}>Remove</button></div>)}<label>Message<textarea name="notes"/></label><button className="button" disabled={busy}>Request quotation</button></form>}
      <h2>Your quotations</h2>{quotes.isPending && <Skeleton label="Loading quotations"/>}{quotes.error && <p role="alert">{quotes.error.message}</p>}{quotes.data?.length === 0 && <p>No quotations yet.</p>}
      <div className="row-list">{quotes.data?.map(row => <div className="card flow" key={row.id}><p><strong>{row.status.toLowerCase()}</strong>{row.expiresAt && " · Expires " + inIndia(row.expiresAt)}</p>{row.items.map(item => <p key={item.id}>{item.variant.product.name} · {item.variant.label} × {item.quantity} · {rupees(item.price)} each</p>)}{row.notes && <p>{row.notes}</p>}{row.orderId ? <Link className="text-link" href={"/orders/" + row.orderId}>View order</Link> : row.status === "OFFERED" && row.expiresAt && new Date(row.expiresAt).getTime() > Date.now() && <Link className="button" href={"/checkout?quote=" + row.id}>Accept and checkout</Link>}</div>)}</div>
    </>}<p className="form-feedback" role="status">{message}</p>
  </div>;
}
