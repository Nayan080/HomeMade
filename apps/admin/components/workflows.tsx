"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import Link from "next/link";
import { api, display, entries, object, type Row } from "../lib/api";
import { fields } from "./definitions";
import { Editor, Table, label, rowLabel } from "./editor";

const { t, n, d, b, ref, list, date, nullable, long, r } = fields;
export function RecordActions({ name, row, refresh }: { name: string; row: Row; refresh: () => void }) {
  const key = String(row.id);
  const post = (path: string, method = "POST") => (data: Row) => api("admin/" + path, method, data);
  if (name === "orders") return <OrderPanel id={key}/>;
  if (name === "customers") return <CustomerPanel id={key}/>;
  if (name === "inventory") return <section className="record-actions"><h2>Inventory · {display(object(row.batch).code)}</h2><p>{display(row.available)} units · Expires {display(object(row.batch).expiresAt)}</p>
    <Editor title="Adjust quantity" fields={[n("delta","Change in units"),t("reason","Reason",true)]} action={post("inventory/" + key + "/adjust")} done={refresh}/>
    <Editor title="Transfer stock" fields={[ref("warehouseId","Destination",r("warehouses")),n("quantity","Units")]} action={post("inventory/" + key + "/transfer")} done={refresh}/><Movements id={key}/>
  </section>;
  if (name === "batches") return <section className="record-actions"><h2>Batch {display(row.code)}</h2>
    {row.status === "PENDING" && <Editor title="Quality inspection" fields={[b("passed","Pass inspection and release stock"),long("notes","Inspection notes",true),list("packaging","Packaging used for approval",[ref("packagingId","Packaging material",r("packaging")),d("quantity","Quantity")])]} action={post("operations/batches/" + key + "/inspect")} done={refresh}/>}
    {row.status === "APPROVED" && <Editor title="Block this batch from sale" fields={[t("reason","Reason",true)]} button="Block batch" action={post("operations/batches/" + key + "/block")} done={refresh}/>}
    <h3>Quality checks</h3><Table rows={entries(row.checks)} columns={["passed","notes","createdAt"]}/><h3>Order allocations</h3><Table rows={entries(row.orderItems)} columns={["itemId","quantity"]}/>
  </section>;
  if (name === "lots") return <section className="record-actions"><h2>Lot {display(row.code)}</h2><p>{display(object(row.material).name)} · {display(row.remaining)} {display(object(row.material).unit)}</p><p>Receipt {display(object(row.receipt).reference)} · Received {display(row.createdAt)} · Expires {display(row.expiresAt)}</p>
    <Editor title="Lot eligibility" fields={[b("blocked","Block this material lot"),t("reason","Reason",true)]} record={row} action={post("operations/lots/" + key + "/block","PATCH")} done={refresh}/>
  </section>;
  if (name === "purchases") return <section className="record-actions"><h2>{rowLabel(row)}</h2><Table rows={entries(row.items)} columns={["materialId","quantity","unitCost"]}/>
    {row.status === "OPEN" && <Editor title="Receive goods" fields={[t("reference","Receipt reference",true),ref("warehouseId","Receiving warehouse",r("warehouses")),list("lots","Received lots",[ref("purchaseItemId","Purchase line","purchase-items"),t("code","Supplier lot code",true),d("quantity","Received quantity"),date("expiresAt","Expiry",false)])]}
      choices={{"purchase-items": entries(row.items).map(item => ({ id: String(item.id), label: String(object(item.material).name || item.materialId) + " · " + item.quantity }))}}
      action={post("operations/purchases/" + key + "/receipt")} done={refresh}/>}
    <Editor title="Record supplier payment" fields={[t("reference","Payment reference",true),d("amount","Amount")]} action={post("operations/purchases/" + key + "/payment")} done={refresh}/>
    <h3>Goods receipts</h3><Table rows={entries(row.receipts)} columns={["reference","receivedAt"]}/><h3>Supplier payments</h3><Table rows={entries(row.payments)} columns={["reference","amount","createdAt"]}/>
  </section>;
  if (name === "production") return <section className="record-actions"><h2>Production order</h2><p>Stage · {display(row.status)}</p>
    <Table rows={entries(object(row.recipeSnapshot).items)} columns={["sku","name","required","unit"]}/>
    {row.status === "PLANNED" && <Editor title="Start production and allocate raw material lots" fields={[]} button="Start production" action={post("operations/production/" + key + "/start")} done={refresh}/>}
    {row.status === "IN_PROGRESS" && <Editor title="Complete production" fields={[n("units","Actual packs"),t("code","Finished batch code",true),date("expiresAt","Best before"),d("otherCost","Other costs","0")]} action={post("operations/production/" + key + "/complete")} done={refresh}/>}
    <h3>Raw material used</h3><Table rows={entries(row.consumption)} columns={["lotId","quantity","unitCost"]}/><h3>Packaging used</h3><Table rows={entries(row.packaging)} columns={["lotId","quantity","unitCost"]}/><Link href="/batches" className="button">Open quality inspections</Link>
  </section>;
  if (name === "recipes") return <section className="record-actions"><h2>{rowLabel(row)}</h2><Table rows={entries(row.items)} columns={["materialId","quantity"]}/></section>;
  if (name === "applications") {
    const profile = object(row.profile);
    return <section className="record-actions"><h2>{display(profile.businessName)}</h2><p>{display(profile.address)} · GSTIN {display(profile.gstin)}</p>
      {row.status === "PENDING" && <Editor title="Review application" fields={[b("approved","Approve trade account"),nullable(ref("termId","Payment terms",r("payment-terms"))),long("notes","Review notes")]} action={post("wholesale/applications/" + key + "/review")} done={refresh}/>}
      {profile.status === "APPROVED" && <Editor title="Set customer-specific pricing" fields={[ref("variantId","Pack",r("variants")),d("price","Unit price"),n("minimum","Minimum packs")]} action={post("wholesale/profiles/" + profile.id + "/price","PUT")} done={refresh}/>}
    </section>;
  }
  if (name === "quotes") return <section className="record-actions"><h2>Quotation for {display(object(row.profile).businessName)}</h2><Table rows={entries(row.items)} columns={["variantId","quantity","price"]}/>
    {["REQUESTED","OFFERED"].includes(String(row.status)) && <Editor title="Send an offer" fields={[date("expiresAt","Offer expiry"),long("notes","Message"),list("prices","Override offered prices",[ref("itemId","Quotation line","quote-items"),d("price","Offered unit price")])]}
      choices={{"quote-items": entries(row.items).map(item => ({ id: String(item.id), label: item.variantId + " · " + item.quantity + " packs" }))}} action={post("wholesale/quotes/" + key + "/offer")} done={refresh}/>}
  </section>;
  if (name === "enquiries") return <section className="record-actions"><h2>{display(row.subject)}</h2><p>{display(row.name)} · {display(row.email)}</p><p className="pre">{display(row.body)}</p>
    <Editor title="Update enquiry" record={row} fields={[b("resolved","Resolved")]} action={post("enquiries/" + key,"PATCH")} done={refresh}/></section>;
  if (name === "staff") return <section className="record-actions"><h2>{display(row.name)}</h2><p>{display(row.email)} · {entries(row.roles).map(role => display(object(role.role).name)).join(", ")}</p>
    <Editor title="Staff access" record={row} fields={[b("blocked","Block access and revoke sessions")]} action={post("staff/" + key,"PATCH")} done={refresh}/></section>;
  return <p className="panel">{rowLabel(row)}</p>;
}
function Movements({ id }: { id: string }) {
  const result = useQuery({ queryKey:["movements",id], queryFn:() => api<Row[]>("admin/inventory/" + id + "/movements") });
  return <><h3>Recent stock movements</h3>{result.error && <p role="alert">{result.error.message}</p>}{result.data && <Table rows={result.data} columns={["kind","delta","reason","createdAt"]}/>}</>;
}
function CustomerPanel({ id }: { id: string }) {
  const path = "admin/customers/" + id;
  const result = useQuery({ queryKey:[path], queryFn:() => api<Row>(path) });
  const row = result.data;
  if (!row) return <p role="status">{result.error?.message || "Loading customer…"}</p>;
  return <section className="record-actions"><h2>{display(row.name)}</h2><p>{display(row.email)} · {row.verifiedAt ? "Verified email" : "Email awaiting verification"}</p>
    <Editor title="Customer controls" fields={[b("blocked","Block account"),long("internalNotes","Internal notes")]} record={row} action={data => api(path,"PATCH",data)} done={() => void result.refetch()}/>
    <h3>Order history</h3><Table rows={entries(row.orders)} columns={["number","status","total"]}/><h3>Delivery addresses</h3><Table rows={entries(row.addresses)} columns={["name","line1","city","state","postalCode"]}/></section>;
}

const transitions: Record<string, string[]> = { PENDING_PAYMENT: ["CANCELLED"], CONFIRMED: ["PROCESSING","CANCELLED"], PROCESSING: ["READY","CANCELLED"], READY: ["DISPATCHED","CANCELLED"], DISPATCHED: ["DELIVERED"] };
function OrderPanel({ id }: { id: string }) {
  const path = "admin/orders/" + id;
  const result = useQuery({ queryKey:[path], queryFn:() => api<Row>(path) });
  const [response, setResponse] = useState<Row>();
  const row = result.data;
  if (!row) return <p role="status">{result.error?.message || "Loading order…"}</p>;
  const update = (suffix: string, method = "POST") => (data: Row) => api(path + suffix,method,data);
  const done = (value: unknown) => { setResponse(object(value)); void result.refetch(); };
  const current = String(row.status);
  const shipping = object(row.shipment);
  const payment = object(row.payment);
  const invoice = object(row.invoice);
  const seller = object(invoice.sellerSnapshot);
  const labels = typeof response?.label_url === "string" && response.label_url.startsWith("https://") ? response.label_url : null;
  return <section className="record-actions"><h2>Order {display(row.numberPrefix)}{display(row.number)}</h2><div className="overview-grid"><div className="panel"><h3>Order summary</h3><dl className="totals">{["status","method","total","tax","shipping","discount","createdAt","cancellationRequestedAt"].map(key => <div key={key}><dt>{label(key)}</dt><dd>{display(row[key])}</dd></div>)}</dl></div>
    <div className="panel"><h3>Customer &amp; shipping</h3><p>{display(object(row.user).name)} · {display(object(row.user).email)}</p><p>{["line1","line2","city","state","postalCode"].map(key => object(row.shippingAddress)[key]).filter(Boolean).join(", ")}</p><p>Payment {display(payment.status)} · {display(shipping.carrier)} · {display(shipping.awb)}</p>
      {invoice.number != null && <p>Invoice {display(seller.invoicePrefix)}{display(invoice.number)} · {display(seller.businessName)} · {display(seller.gstin)} <button type="button" className="secondary compact" onClick={() => window.print()}>Print invoice</button></p>}</div></div>
    <Table rows={entries(row.items)} columns={["sku","hsn","productName","label","quantity","total","tax"]}/>
    <h3>Allocated batches</h3><Table rows={entries(row.items).flatMap(item => entries(item.batches).map(batch => ({ ...batch, sku: item.sku })))} columns={["sku","batch.code","batch.status","batch.expiresAt","quantity"]}/>
    <h3>Status history</h3><Table rows={entries(row.history)} columns={["createdAt","status","note"]}/>
    {transitions[current]?.length > 0 && <Editor key={current} title="Update order status" fields={[{key:"status",label:"Next status",type:"select",required:true,choices:transitions[current]}]} action={update("","PATCH")} done={done}/>}
    <Editor title="Internal notes" fields={[long("internalNotes","Notes")]} record={row} action={update("","PATCH")} done={done}/>
    {payment.status === "PENDING" && ["COD","TERMS"].includes(String(row.method)) && current !== "CANCELLED" && <Editor title="Record collected payment" fields={[t("reference","Collection reference",true)]} action={update("/payment")} done={done}/>}
    {row.method === "RAZORPAY" && <Editor title="Reconcile with Razorpay" fields={[]} button="Reconcile" action={update("/reconcile")} done={done}/>}
    {row.method === "RAZORPAY" && current === "CANCELLED" && ["CAPTURED","REFUND_PENDING"].includes(String(payment.status)) && <Editor title="Refund the payment" fields={[t("reason","Reason",true)]} action={update("/refund")} done={done}/>}
    {entries(payment.attempts).length > 0 && <Table rows={entries(payment.attempts)} columns={["providerId","amount","status","updatedAt"]}/>}
    {entries(payment.refunds).length > 0 && <Table rows={entries(payment.refunds)} columns={["amount","status","reason","createdAt"]}/>}
    {Object.keys(shipping).length > 0 && <Table rows={entries(shipping.events)} columns={["status","createdAt"]}/>}
    {["READY","DISPATCHED"].includes(current) && (!shipping.provider || shipping.provider === "MANUAL") && <Editor title="Record manual shipment" fields={[t("carrier","Carrier",true),t("awb","Tracking number",true),t("trackingUrl","HTTPS tracking URL")]} record={shipping} action={data => update("/shipment/manual")({ ...data, trackingUrl: data.trackingUrl || undefined })} done={done}/>}
    {current === "READY" && !shipping.provider && <Editor title="Book with Shiprocket" fields={[d("length","Length (cm)"),d("breadth","Breadth (cm)"),d("height","Height (cm)"),d("weight","Weight (kg)")]} action={data => update("/shipment/book")(Object.fromEntries(Object.entries(data).map(([key,value]) => [key,Number(value)])))} done={done}/>}
    {shipping.provider === "SHIPROCKET" && shipping.providerShipmentId != null && <>{!shipping.awb && <Editor title="Assign airway bill" fields={[{...n("courierId","Courier ID"),required:false}]} action={update("/shipment/awb")} done={done}/>}
      {Boolean(shipping.awb) && <Editor title="Generate label" fields={[]} button="Generate label" action={update("/shipment/label")} done={done}/>}
      <Editor title="Retrieve provider tracking" fields={[]} button="Get tracking" action={() => api(path + "/shipment/tracking")} done={done}/>{labels && <a className="button secondary" href={labels}>Open label</a>}{response?.tracking_data != null && <pre className="panel payload">{JSON.stringify(response.tracking_data,null,2)}</pre>}</>}
  </section>;
}
