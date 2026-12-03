"use client";

import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { Boxes, ChevronDown, ClipboardList, LayoutDashboard, Settings, ShoppingBag, Store, UsersRound } from "lucide-react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { ApiError, api, currency, display, downloadReport, entries, object, type Row } from "../lib/api";
import { resources, settingsFields, type Resource } from "./definitions";
import { Editor, Table, rowLabel } from "./editor";
import { RecordActions } from "./workflows";
import { AdminSkeleton, AdminToast, MetricValue } from "./ui-motion";

const groups = [
  { title: "Overview", icon: LayoutDashboard, keys: [""] },
  { title: "Commerce", icon: ShoppingBag, keys: ["orders","customers","products","variants","categories","coupons"] },
  { title: "Operations", icon: Boxes, keys: ["inventory","warehouses","suppliers","materials","material-categories","packaging","purchases","lots","recipes","production","batches"] },
  { title: "Wholesale", icon: UsersRound, keys: ["applications","quotes","payment-terms"] },
  { title: "Website", icon: Store, keys: ["banners","pages","faqs","testimonials","enquiries","newsletter"] },
  { title: "Business", icon: Settings, keys: ["reports","settings","staff","audit"] },
];
const lists: Record<string, Resource> = {
  orders: { title:"Orders", endpoint:"admin/orders", columns:["number","user.name","user.email","status","method","total","createdAt"], fields:[] },
  customers: { title:"Customers", endpoint:"admin/customers", columns:["name","email","blocked","verifiedAt","wholesale.status"], fields:[] },
  inventory: { title:"Finished inventory", endpoint:"admin/inventory", columns:["batch.code","warehouse.name","available","batch.status","batch.expiresAt"], fields:[] },
  lots: { title:"Raw material lots", endpoint:"admin/operations/lots", columns:["code","material.name","initialQuantity","remaining","expiresAt","blocked"], fields:[] },
  batches: { title:"Quality & batches", endpoint:"admin/operations/batches", columns:["code","status","producedUnits","manufacturedAt","expiresAt","unitCost"], fields:[] },
  applications: { title:"Wholesale applications", endpoint:"admin/wholesale/applications", columns:["profile.businessName","profile.gstin","status","createdAt"], fields:[] },
  quotes: { title:"Quotations", endpoint:"admin/wholesale/quotes", columns:["profile.businessName","status","expiresAt","createdAt"], fields:[] },
  enquiries: { title:"Contact enquiries", endpoint:"admin/enquiries", columns:["name","email","subject","resolved","createdAt"], fields:[] },
  newsletter: { title:"Newsletter subscribers", endpoint:"admin/newsletter", columns:["email","createdAt"], fields:[] },
  staff: { title:"Staff & access", endpoint:"admin/staff", columns:["name","email","blocked","createdAt"], fields:[{key:"name",label:"Name",required:true},{key:"email",label:"Email",required:true},{key:"role",label:"Role",type:"select",required:true,choices:["CATALOG","FULFILLMENT","OPERATIONS","WHOLESALE","CONTENT"]}], createOnly:true },
  audit: { title:"Audit activity", endpoint:"admin/audit", columns:["action","actor.email","entityId","createdAt"], fields:[] },
};
const statuses = ["PENDING_PAYMENT","CONFIRMED","PROCESSING","READY","DISPATCHED","DELIVERED","CANCELLED"];
const titles: Record<string,string> = { "":"Overview", settings:"Business settings", reports:"Reports" };

export function AdminApp({ route }: { route: string[] }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return <QueryClientProvider client={client}><Console section={route[0] || ""}/></QueryClientProvider>;
}
function Console({ section }: { section: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const actor = useQuery({ queryKey: ["actor"], queryFn: () => api<{ name: string; email: string; permissions: string[] }>("auth/me") });
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      await api("auth/login", "POST", { ...Object.fromEntries(new FormData(event.currentTarget)), admin: true });
      await actor.refetch();
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }
  if (actor.isPending) return <main className="login"><AdminSkeleton label="Loading owner console"/></main>;
  if (!actor.data?.permissions.includes("admin.access")) return <main className="login"><div className="login-panel panel"><Brand/><h1>Owner sign-in</h1>
    <form method="post" onSubmit={login} className="login-form" aria-busy={busy}><label>Administrator email<input name="email" type="email" autoComplete="email" required/></label><label>Password<input name="password" type="password" autoComplete="current-password" required/></label><button disabled={busy}>Sign in</button><p role="alert">{message || (actor.error && !(actor.error instanceof ApiError && actor.error.status === 401) ? actor.error.message : "")}</p></form></div></main>;
  async function logout() {
    try { await api("auth/logout","POST"); await actor.refetch(); }
    catch (error) { setMessage((error as Error).message); }
  }
  return <div className="workspace"><a className="skip" href="#console-main">Skip to content</a>
    <aside className="sidebar"><Brand/><nav aria-label="Owner tools">{groups.map(group => <details key={group.title} open={group.keys.includes(section) || group.title === "Overview" || undefined}>
      <summary><group.icon size={16} aria-hidden="true"/>{group.title}<ChevronDown size={14} className="section-chevron" aria-hidden="true"/></summary><div className="sidebar-links">{group.keys.map(key => <Link key={key} aria-current={key === section ? "page" : undefined} href={"/" + key}>{titles[key] || resources[key]?.title || lists[key]?.title}</Link>)}</div></details>)}</nav></aside>
    <div className="main-wrap"><header className="topbar"><div>{actor.data.name}<span>{actor.data.email}</span></div><button className="secondary compact" onClick={() => void logout()}>Sign out</button></header>
    <main id="console-main" className="main">{message && <AdminToast key={message} message={message} error/>}<div className="panel-route" key={section}><Panel section={section}/></div></main></div></div>;
}
function Brand() { return <Link href="/" className="brand"><span>✦</span><div>Nani’s Nuskha<small>OWNER CONSOLE</small></div></Link>; }
export function Pending({ error, pending }: { error: Error | null; pending: boolean }) {
  return pending ? <AdminSkeleton label="Loading records"/> : error ? <p className="panel error" role="alert">{error.message}</p> : null;
}
function Heading({ title, children }: { title: string; children?: React.ReactNode }) { return <div className="heading"><h1>{title}</h1>{children}</div>; }
function Panel({ section }: { section: string }) {
  if (!section) return <Overview/>;
  if (section === "settings") return <SettingsPanel/>;
  if (section === "reports") return <Reports/>;
  const config = Object.hasOwn(resources, section) ? resources[section] : Object.hasOwn(lists, section) ? lists[section] : undefined;
  return config ? <ResourcePanel name={section} config={config} editable={Object.hasOwn(resources, section)}/> : <Heading title="Section unavailable"/>;
}

function Overview() {
  const result = useQuery({ queryKey:["overview"], queryFn:() => api<Row>("admin/overview") });
  const info = result.data;
  const moneyFields = [["sales","Recorded sales"],["today","Today’s sales"],["month","This month"],["valuation","Inventory value"]];
  const countFields = [["orderCount","Orders"],["customerCount","Customers"],["productCount","Products"],["wholesale","Wholesale orders"]];
  const trend = entries(info?.revenue);
  const max = Math.max(1,...trend.map(row => Number(row.amount)));
  return <><Heading title="Overview"><Link className="button" href="/orders">Manage orders</Link></Heading><Pending error={result.error} pending={result.isPending}/>
    {info && <><div className="metrics">{[...moneyFields, ...countFields].map(([key,title]) => <div className="panel metric" key={key}><span>{title}</span><MetricValue value={info[key]} money={moneyFields.some(([field]) => field === key)}/></div>)}</div>
      <div className="overview-grid"><div className="panel"><h2>Revenue · last 14 days</h2><div className="chart" role="img" aria-label={trend.map(row => row.day + " " + currency(row.amount)).join(", ")}>{trend.map(row => <div className="bar-column" key={String(row.day)} title={row.day + " · " + currency(row.amount)}><div className="bar" style={{height: Number(row.amount) / max * 100 + 2}}/><small>{String(row.day).slice(-2)}</small></div>)}</div></div>
      <div className="panel"><h2>Order status</h2><dl className="totals">{statuses.map(status => <div key={status}><dt>{status.toLowerCase().replaceAll("_"," ")}</dt><dd>{display(object(entries(info.statuses).find(row => row.status === status)?._count)._all || 0)}</dd></div>)}</dl></div></div>
      <h2>Recent orders</h2><Table rows={entries(info.recentOrders)} columns={["number","status","total","createdAt"]}/>
      <h2>Low stock</h2><Table rows={entries(info.lowStock)} columns={["sku","available","threshold"]}/>
      <h2>Recent activity</h2><Table rows={entries(info.activity)} columns={["action","entityId","createdAt"]}/>
    </>}
  </>;
}

function ResourcePanel({ name, config, editable }: { name: string; config: Resource; editable: boolean }) {
  const endpoint = config.endpoint || "admin/records/" + name;
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [opened, setOpened] = useState<Row | null>();
  const [recordOpen, setRecordOpen] = useState(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);
  const query = new URLSearchParams({ page:String(page), ...(search && {q:search}), ...(status && {status}) });
  const result = useQuery({ queryKey: [endpoint,query.toString()], queryFn: () => api<Row[]>(endpoint + "?" + query) });
  function openRecord(record: Row | null) {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setMessage(""); setMessageError(false); setOpened(record); setRecordOpen(true);
  }
  const refresh = () => { void result.refetch(); setRecordOpen(false); setMessageError(false); setMessage("Record saved."); };
  async function archive() {
    if (!opened || !window.confirm("Archive this product and remove it from the shop?")) return;
    try { await api(endpoint + "/" + opened.id, "DELETE"); refresh(); setMessage("Product archived."); }
    catch (error) { setMessageError(true); setMessage((error as Error).message); }
  }
  return <><Heading title={config.title}>{config.fields.length > 0 && <button onClick={() => openRecord(null)}>Create record</button>}</Heading>
    {["products","inventory","orders","customers"].includes(name) && <form className="filters" onSubmit={event => {
      event.preventDefault(); const data = new FormData(event.currentTarget); setSearch(String(data.get("q") || "")); setStatus(String(data.get("status") || "")); setPage(1);
    }}><label>Search<input name="q" type="search" maxLength={100}/></label>{name === "orders" && <label>Status<select name="status"><option value="">All statuses</option>{statuses.map(s => <option key={s}>{s}</option>)}</select></label>}<button className="secondary">Search</button></form>}
    {message && <AdminToast key={message} message={message} error={messageError}/>}
    <Dialog.Root open={recordOpen} onOpenChange={setRecordOpen}><Dialog.Portal>
      <Dialog.Overlay className="admin-overlay"/>
      <Dialog.Content className="admin-dialog" aria-describedby={undefined} onCloseAutoFocus={event => {
        if (!returnFocus.current?.isConnected) return;
        event.preventDefault();
        returnFocus.current.focus();
      }}>
        <div className="admin-dialog-head"><Dialog.Title>{opened ? rowLabel(opened) : config.title}</Dialog.Title><Dialog.Close asChild><button className="secondary compact">Close record</button></Dialog.Close></div>
        {opened !== undefined && (opened === null || (editable && !config.createOnly)
          ? <Editor key={String(opened?.id || "new")} title={opened ? "Edit " + rowLabel(opened) : "New record"} fields={config.fields} record={opened || {}} action={data => api(opened ? endpoint + "/" + opened.id : endpoint, opened ? "PUT" : "POST",data)} done={refresh}/>
          : <RecordActions key={String(opened.id)} name={name} row={opened} refresh={refresh}/>)}
        {opened && name === "products" && <button className="danger" onClick={() => void archive()}>Archive product</button>}
        {messageError && message && <p role="alert">{message}</p>}
      </Dialog.Content>
    </Dialog.Portal></Dialog.Root>
    <Pending error={result.error} pending={result.isPending}/>{result.data && <Table rows={result.data} columns={config.columns} select={["newsletter","audit"].includes(name) ? undefined : openRecord}/>}
    <div className="actions">{page > 1 && <button className="secondary" onClick={() => setPage(page - 1)}>Previous page</button>}{result.data?.length === 30 && <button className="secondary" onClick={() => setPage(page + 1)}>Next page</button>}</div>
  </>;
}
function SettingsPanel() {
  const result = useQuery({queryKey:["settings"],queryFn:() => api<Row>("admin/settings")});
  return <><Heading title="Business settings"/><Pending error={result.error} pending={result.isPending}/>{result.data && <Editor title="Business information and checkout" fields={settingsFields} record={result.data} action={data => api("admin/settings","PUT",data)} done={() => void result.refetch()}/>}</>;
}
function Reports() {
  const [message, setMessage] = useState("");
  const reports = [["sales","Sales and revenue"],["orders","Orders"],["products","Product performance"],["inventory","Inventory"],["manufacturing","Manufacturing"],["wholesale","Wholesale"],["customers","Customers"],["payments","Payments"],["gst","GST line items"]];
  return <><Heading title="Reports"/><div className="metrics">{reports.map(([key,name]) => <div className="panel metric" key={key}><ClipboardList size={19}/><h2>{name}</h2><button className="secondary" onClick={() => { void downloadReport(key).then(() => setMessage(name + " report downloaded.")).catch(error => setMessage(error.message)); }}>Download CSV</button></div>)}</div><p role="status">{message}</p></>;
}
