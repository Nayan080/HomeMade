"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { Check, ShoppingBag } from "lucide-react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ApiError, api, inIndia, rupees } from "../lib/api";

import type { CartLine } from "../lib/cart-interaction";
import { Skeleton } from "./skeleton";

type Address = { id: string; name: string; phone: string; line1: string; line2?: string; city: string; state: string; postalCode: string };
type Order = { id: string; number: number; numberPrefix: string; status: string; method: string; total: string; subtotal: string; tax: string; shipping: string; discount: string; createdAt: string; paymentDueAt?: string; payment?: { status: string }; invoice?: { number: number; issuedAt: string; sellerSnapshot: { businessName: string; gstin: string; address: string; invoicePrefix: string } }; shippingAddress: Address; billingAddress: Address; items: { id: string; productName: string; sku: string; label: string; hsn?: string; quantity: number; unitPrice: string; total: string; tax: string }[]; history: { id: string; status: string; createdAt: string }[]; shipment?: { carrier: string; awb?: string; trackingUrl?: string; status: string; events: { id: string; status: string; createdAt: string }[] }; cancellationRequestedAt?: string };

export function ClientScope({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 10_000 } } }));
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
const formData = (event: FormEvent<HTMLFormElement>) => Object.fromEntries(new FormData(event.currentTarget));
const errorText = (error: unknown) => error instanceof Error ? error.message : "Please try again.";
const status = (value: string) => value.toLowerCase().replaceAll("_", " ");
function State({ error, pending }: { error?: Error | null; pending?: boolean }) {
  if (pending) return <Skeleton label="Loading"/>;
  if (error instanceof ApiError && error.status === 401) return <p className="card">Please <Link className="text-link" href="/login">sign in</Link> to continue.</p>;
  return error ? <p className="notice" role="alert">{errorText(error)}</p> : null;
}

const modes = {
  login: { title: "Welcome back", button: "Sign in", path: "login" },
  register: { title: "Create an account", button: "Create account", path: "register" },
  "forgot-password": { title: "Forgot your password?", button: "Send reset link", path: "forgot-password" },
  "reset-password": { title: "Set a new password", button: "Update password", path: "reset-password" },
  "verify-email": { title: "Verify your email", button: "Verify email", path: "verify-email" },
};
export type AuthMode = keyof typeof modes;

export function AuthForm({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  const current = modes[mode];
  const login = mode === "login";
  const register = mode === "register";
  const reset = mode === "reset-password";
  const verify = mode === "verify-email";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const data = formData(event);
    if (reset || verify) data.token = location.hash.slice(1);
    try {
      await api("auth/" + current.path, "POST", data);
      if (login) { window.dispatchEvent(new Event("nani-cart")); router.push("/account"); return; }
      if (register) router.push("/login?registered=1");
      else setMessage(reset ? "Password updated. You can now sign in." : verify ? "Your email is verified." : "If we found your account, you’ll receive a password reset link.");
    } catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="section shell narrow flow"><h1>{current.title}</h1>
    <form className="form card" method="post" onSubmit={submit}>{register && <label>Name<input name="name" required maxLength={150} autoComplete="name"/></label>}
      {!reset && !verify && <label>Email address<input name="email" type="email" required autoComplete="email"/></label>}
      {(register || reset || login) && <label>{reset ? "New password" : "Password"}<input name="password" type="password" required minLength={login ? 1 : 12} maxLength={72} autoComplete={login ? "current-password" : "new-password"}/></label>}
      {verify && <p>Confirm that this email address belongs to you.</p>}
      <button className="button" disabled={!ready || busy}>{current.button}</button><span role="status">{message}</span>
    </form>
    {login ? <p><Link className="text-link" href="/register">Create an account</Link> <span className="link-separator">/</span> <Link className="text-link" href="/forgot-password">Forgot password?</Link></p> : <Link className="text-link" href="/login">Sign in</Link>}
  </section>;
}

function AddressFields({ row }: { row?: Address }) {
  return <>{([["name", "Recipient name"], ["phone", "Phone"], ["line1", "Street address"], ["line2", "Apartment or landmark"], ["city", "City"], ["state", "State"], ["postalCode", "PIN code"]] as const).map(([key, label]) =>
    <label key={key}>{label}<input inputMode={key === "postalCode" ? "numeric" : undefined} name={key} defaultValue={row?.[key] || ""} required={key !== "line2"} pattern={key === "postalCode" ? "[1-9][0-9]{5}" : undefined}/></label>)}</>;
}

export function Account({ addressesOnly = false }: { addressesOnly?: boolean }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<Address | null>(null);
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => api<{ name: string; email: string; phone?: string; verifiedAt?: string }>("account") });
  const addresses = useQuery({ queryKey: ["addresses"], queryFn: () => api<Address[]>("account/addresses"), enabled: !!profile.data });
  async function action(fn: () => Promise<unknown>, success: string) {
    try { await fn(); setMessage(success); }
    catch (error) { setMessage(errorText(error)); }
  }
  return <section className="section shell narrow flow"><h1>{addressesOnly ? "Delivery addresses" : "My account"}</h1>
    <State error={profile.error} pending={profile.isPending}/>
    {profile.data && <>
      <nav className="inline-form" aria-label="Account"><Link className="text-link" href="/account">Profile</Link><Link className="text-link" href="/account/addresses">Addresses</Link><Link className="text-link" href="/orders">Orders</Link><Link className="text-link" href="/wholesale">Wholesale</Link></nav>
      {!addressesOnly && <><form className="form card" onSubmit={event => {
        event.preventDefault(); const data = formData(event);
        void action(async () => { await api("account", "PATCH", { name: data.name, phone: data.phone || null }); await profile.refetch(); }, "Profile saved.");
      }}><p>{profile.data.email}</p><label>Name<input name="name" defaultValue={profile.data.name} required/></label><label>Phone<input name="phone" type="tel" defaultValue={profile.data.phone || ""}/></label><button className="button">Save profile</button></form>
        {!profile.data.verifiedAt && <button type="button" className="button outline" onClick={() => void action(() => api("auth/resend-verification", "POST"), "Verification email requested.")}>Resend verification email</button>}
        <button type="button" className="button outline" onClick={() => void action(async () => { await api("auth/logout", "POST"); window.dispatchEvent(new Event("nani-cart")); router.push("/"); }, "Signed out.")}>Sign out</button>
      </>}
      {addressesOnly && <><State error={addresses.error} pending={addresses.isPending}/><div className="row-list">{addresses.data?.map(row => <div className="card row-card" key={row.id}><p><strong>{row.name}</strong><br/>{row.line1}, {row.city} {row.postalCode}</p><div className="inline-form"><button className="button outline" type="button" onClick={() => setEditing(row)}>Edit</button><button className="button outline" type="button" onClick={() => void action(async () => { await api("account/addresses/" + row.id, "DELETE"); if (editing?.id === row.id) setEditing(null); await addresses.refetch(); }, "Address removed.")}>Remove</button></div></div>)}</div>
        <form className="form card" key={editing?.id || "new"} onSubmit={event => {
          event.preventDefault(); const data = formData(event); const form = event.currentTarget;
          void action(async () => { await api(editing ? "account/addresses/" + editing.id : "account/addresses", editing ? "PATCH" : "POST", data); form.reset(); setEditing(null); await addresses.refetch(); }, "Address saved.");
        }}><h2>{editing ? "Edit address" : "Add an address"}</h2><AddressFields row={editing ?? undefined}/><button className="button">Save address</button>{editing && <button type="button" className="button outline" onClick={() => setEditing(null)}>Cancel edit</button>}</form></>}
    </>}<p role="status">{message}</p>
  </section>;
}

export function Cart() {
  const cart = useQuery({ queryKey: ["cart"], queryFn: () => api<CartLine[]>("cart") });
  const reduce = useReducedMotion();
  const [message, setMessage] = useState("");
  async function update(variantId: string, quantity: number) {
    try {
      await api("cart", "PUT", { variantId, quantity });
      await cart.refetch();
      window.dispatchEvent(new Event("nani-cart"));
      setMessage("Bag updated.");
    } catch (error) { setMessage(errorText(error)); }
  }
  return <section className="section shell narrow flow"><h1 className="cart-heading">Your bag</h1><State error={cart.error} pending={cart.isPending}/>
    {cart.data?.length === 0 && <p className="card">Your bag is empty. <Link className="text-link" href="/shop">Browse the shop</Link></p>}
    <div className="row-list"><AnimatePresence initial={false}>{cart.data?.map(row => <m.article className="card row-card cart-line" key={row.id}
      initial={reduce ? false : { opacity: .4, y: 7 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0, x: -10 }}>
      <p><Link className="text-link" href={"/products/" + row.variant.product.slug}>{row.variant.product.name}</Link><br/>{row.variant.label} · {rupees(row.variant.retail)} each
        <strong className="value-swap" key={row.quantity}>{rupees(Math.round(Number(row.variant.retail) * 100) * row.quantity / 100)} for {row.quantity}</strong></p>
      <form className="inline-form" onSubmit={event => { event.preventDefault(); void update(row.variantId, Number(formData(event).quantity)); }}>
        <label>Qty <input key={row.quantity} name="quantity" type="number" min="1" max="100000" defaultValue={row.quantity} required/></label><button className="button outline">Update</button><button className="button outline" type="button" onClick={() => void update(row.variantId, 0)}>Remove</button>
      </form>
    </m.article>)}</AnimatePresence></div>
    {Boolean(cart.data?.length) && <Link className="button" href="/checkout">Continue to checkout</Link>}<p role="status">{message}</p>
  </section>;
}

type Totals = { subtotal: string; discount: string; shipping: string; tax: string; total: string };
const methodTitle: Record<string, string> = { COD: "Cash on delivery", RAZORPAY: "Online payment", SIMULATOR: "Development payment simulator", TERMS: "Approved payment terms" };
export function Checkout({ quoteId }: { quoteId?: string }) {
  const router = useRouter();
  const options = useQuery({ queryKey: ["methods"], queryFn: () => api<{ methods: string[] }>("checkout/options") });
  const addresses = useQuery({ queryKey: ["addresses"], queryFn: () => api<Address[]>("account/addresses") });
  const profile = useQuery({ queryKey: ["wholesale"], queryFn: () => api<{ term: object | null } | null>("wholesale/profile"), enabled: !!quoteId });
  const [quote, setQuote] = useState<Totals>();
  const [requestKey, setRequestKey] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const methods = [...(options.data?.methods || []), ...(profile.data?.term ? ["TERMS"] : [])];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const key = requestKey || crypto.randomUUID();
    setRequestKey(key); setMessage(""); setBusy(true);
    const fields = formData(event);
    const data = { addressId: fields.addressId, billingAddressId: fields.billingAddressId || undefined, method: fields.method, coupon: fields.coupon || undefined, requestKey: key, quoteId };
    try {
      if (!quote) { setQuote(await api<Totals>("checkout/preview", "POST", data)); return; }
      const order = await api<Order>("checkout", "POST", data);
      window.dispatchEvent(new Event("nani-cart"));
      router.push("/orders/" + order.id + "?placed=1");
    } catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="section shell narrow flow"><h1 className="checkout-heading">{quoteId ? "Wholesale checkout" : "Checkout"}</h1><State error={addresses.error || options.error} pending={addresses.isPending || options.isPending}/>
    {addresses.data && <>{!addresses.data.length && <p className="card">Add a <Link href="/account/addresses" className="text-link">delivery address</Link> to place an order.</p>}
      {!!addresses.data.length && <form className="form card checkout-form" onSubmit={submit} onChange={() => setQuote(undefined)} aria-busy={busy}>
        <ol className="checkout-steps" aria-label="Checkout progress"><li aria-current={!quote ? "step" : undefined}>Delivery &amp; payment</li><li aria-current={quote ? "step" : undefined}>Order review</li></ol>
        <label>Delivery address<select name="addressId" required>{addresses.data.map(row => <option value={row.id} key={row.id}>{row.name}, {row.line1}, {row.city} {row.postalCode}</option>)}</select></label>
        <label>Billing address<select name="billingAddressId"><option value="">Same as delivery</option>{addresses.data.map(row => <option value={row.id} key={row.id}>{row.name}, {row.line1}, {row.city} {row.postalCode}</option>)}</select></label>
        {methods.length ? <label>Payment method<select name="method" required>{methods.map(method => <option key={method} value={method}>{methodTitle[method]}</option>)}</select></label> : <p>There are no payment methods currently available.</p>}
        <label>Coupon code<input name="coupon" maxLength={40}/></label>
        {quote && <dl className="facts checkout-totals"><dt>Subtotal</dt><dd>{rupees(quote.subtotal)}</dd><dt>Discount</dt><dd>{rupees(quote.discount)}</dd><dt>Shipping</dt><dd>{rupees(quote.shipping)}</dd><dt>Tax included</dt><dd>{rupees(quote.tax)}</dd><dt>Total</dt><dd><strong>{rupees(quote.total)}</strong></dd></dl>}
        <button className="button" disabled={busy || !methods.length}>{busy ? "Working…" : quote ? "Place order" : "Review total"}</button>
      </form>}<Link className="text-link" href="/account/addresses">Manage addresses</Link></>}<p role="status">{message}</p>
  </section>;
}

export function Orders() {
  const [page, setPage] = useState(1);
  const orders = useQuery({ queryKey: ["orders", page], queryFn: () => api<Order[]>("orders?page=" + page) });
  return <section className="section shell narrow flow"><h1>My orders</h1><State error={orders.error} pending={orders.isPending}/>
    {orders.data?.length === 0 && <p>No orders on this page.</p>}<div className="row-list">{orders.data?.map(row => <Link className="card row-card" href={"/orders/" + row.id} key={row.id}><div><strong>Order {row.numberPrefix}{row.number}</strong><br/>{inIndia(row.createdAt)}</div><span>{status(row.status)}</span><strong>{rupees(row.total)}</strong></Link>)}</div>
    <div className="inline-form">{page > 1 && <button className="button outline" onClick={() => setPage(page - 1)}>Previous</button>}{orders.data?.length === 20 && <button className="button outline" onClick={() => setPage(page + 1)}>Next</button>}</div>
  </section>;
}

type RazorCallback = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorOptions = { key: string; amount: number; currency: string; order_id: string; name: string; handler: (data: RazorCallback) => void };
type RazorWindow = Window & { Razorpay?: new (options: RazorOptions) => { open: () => void } };
export function OrderDetail({ id, placed, tracking, invoice }: { id: string; placed?: boolean; tracking?: boolean; invoice?: boolean }) {
  const order = useQuery({ queryKey: ["order", id], queryFn: () => api<Order>("orders/" + encodeURIComponent(id)) });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const row = order.data;
  const path = "/orders/" + id;
  async function action(work: () => Promise<unknown>, success?: string) {
    setBusy(true); setMessage("");
    try { await work(); await order.refetch(); if (success) setMessage(success); }
    catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }
  async function razor() {
    const handler = (window as RazorWindow).Razorpay;
    if (!handler) throw new Error("The payment window is still loading. Please try again.");
    const settings = await api<{ key: string; providerOrderId: string; amount: number; currency: string }>("orders/" + id + "/payments/start", "POST");
    new handler({ key: settings.key, amount: settings.amount, currency: settings.currency, order_id: settings.providerOrderId, name: "Nani’s Nuskha",
      handler: data => void action(() => api("orders/" + id + "/payments/verify", "POST", data), "Payment status refreshed.") }).open();
  }
  return <section className="section shell narrow flow"><h1>{tracking ? "Track your order" : invoice ? "Invoice" : row ? "Order " + row.numberPrefix + row.number : "Order details"}</h1><State error={order.error} pending={order.isPending}/>
    {row && <>{placed && <p className="notice order-feedback" role="status">{row.status === "PENDING_PAYMENT" ? <ShoppingBag size={21} aria-hidden="true"/> : <Check size={21} aria-hidden="true"/>}{row.status === "PENDING_PAYMENT" ? "Your order is reserved. Complete payment to confirm it." : "Your order has been placed."}</p>}
      {!invoice && <nav className="inline-form" aria-label="Order links"><Link className="text-link" href="/orders">All orders</Link><Link className="text-link" href={tracking ? path : path + "/tracking"}>{tracking ? "Order details" : "Track order"}</Link>{row.invoice && <Link className="text-link" href={path + "/invoice"}>Invoice</Link>}</nav>}
      {invoice && (row.invoice ? <div className="card flow"><h2>{row.invoice.sellerSnapshot.invoicePrefix}{row.invoice.number}</h2><p>{row.invoice.sellerSnapshot.businessName} · {inIndia(row.invoice.issuedAt)}<br/>{row.invoice.sellerSnapshot.address}<br/>{row.invoice.sellerSnapshot.gstin}</p><p>Bill to {row.billingAddress.name}, {row.billingAddress.line1}, {row.billingAddress.city} {row.billingAddress.postalCode}</p><button className="button outline" onClick={() => window.print()}>Print invoice</button></div> : <p>There is no invoice for this order yet.</p>)}
      {!tracking && <div className="card flow"><p><strong>{rupees(row.total)}</strong> · {status(row.status)} · {methodTitle[row.method]} · {row.payment ? status(row.payment.status) : "pending"}</p>
        <div className="row-list">{row.items.map(item => <p key={item.id}>{item.productName} · {item.label} × {item.quantity} · {rupees(item.total)}{invoice && <><br/>SKU {item.sku} {item.hsn && "· HSN " + item.hsn} · tax {rupees(item.tax)}</>}</p>)}</div>
        <dl className="facts"><dt>Subtotal</dt><dd>{rupees(row.subtotal)}</dd><dt>Discount</dt><dd>{rupees(row.discount)}</dd><dt>Shipping</dt><dd>{rupees(row.shipping)}</dd><dt>Tax included</dt><dd>{rupees(row.tax)}</dd></dl></div>}
      {tracking && <div className="card flow"><p>{row.shipment ? <>{row.shipment.carrier} · {status(row.shipment.status)} {row.shipment.awb && "· " + row.shipment.awb}</> : "Tracking details will appear when a shipment is recorded."}</p>{row.shipment?.trackingUrl && <a className="text-link" href={row.shipment.trackingUrl}>Open carrier tracking</a>}
        <ul>{[...row.history, ...(row.shipment?.events || [])].sort((a,b) => a.createdAt.localeCompare(b.createdAt)).map(event => <li key={event.id}>{inIndia(event.createdAt)} · {status(event.status)}</li>)}</ul></div>}
      {!tracking && !invoice && row.status === "PENDING_PAYMENT" && row.method === "RAZORPAY" && <><Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive"/><button className="button" disabled={busy} onClick={() => void action(razor)}>Continue to payment</button></>}
      {!tracking && !invoice && row.status === "PENDING_PAYMENT" && row.method === "SIMULATOR" && <div className="inline-form">{["success","failure"].map(outcome => <button className="button outline" key={outcome} disabled={busy} onClick={() => void action(() => api("orders/" + id + "/payments/simulate", "POST", { outcome }))}>Simulate {outcome}</button>)}</div>}
      {!tracking && !invoice && (row.cancellationRequestedAt ? <p>Cancellation requested.</p> : ["CONFIRMED", "PROCESSING", "READY", "PENDING_PAYMENT"].includes(row.status) && <button className="button outline" disabled={busy} onClick={() => void action(() => api("orders/" + id + "/cancel-request", "POST"))}>Request cancellation</button>)}
    </>}<p role="status">{message}</p>
  </section>;
}
