"use client";
import { useEffect, useState, type FormEvent } from "react";
import { api, display, entries, object, type Row } from "../lib/api";
import type { Field } from "./definitions";

type Option = { id: string; label: string };
export function rowLabel(row: Row) {
  return String(row.name || row.label || row.title || row.reference || row.sku || row.code || object(row.material).name || row.number || row.email || row.id || "");
}
function initial(fields: Field[], record: Row): Row {
  return Object.fromEntries(fields.map(field => {
    const value = record[field.key] ?? field.defaultValue;
    const alternate = field.key === "productIds" ? entries(record.products).map(row => row.productId) : field.key === "categoryIds" ? entries(record.categories).map(row => row.categoryId) : undefined;
    if (field.type === "list") return [field.key, entries(value).map(row => initial(field.children || [], row))];
    if (field.type === "refs") return [field.key, Array.isArray(value) ? value : alternate || []];
    if (field.type === "date" && typeof value === "string") {
      const at = new Date(value);
      return [field.key, new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0,16)];
    }
    return [field.key, value ?? (field.type === "yes" ? false : "")];
  }));
}
function encode(fields: Field[], data: Row): Row {
  const output: Row = {};
  for (const field of fields) {
    const value = data[field.key];
    if (field.type === "list") output[field.key] = entries(value).map(row => encode(field.children || [], row));
    else if (value === "" && field.nullable) output[field.key] = null;
    else if (value === "" && ["date","number","decimal","ref"].includes(field.type || "") && !field.required) continue;
    else if (field.type === "date") output[field.key] = new Date(String(value)).toISOString();
    else if (field.type === "number") output[field.key] = Number(value);
    else if (field.type === "decimal") output[field.key] = String(value);
    else output[field.key] = value;
  }
  return output;
}

function Reference({ field, value, onChange, supplied }: { field: Field; value: unknown; onChange: (value: unknown) => void; supplied: Record<string, Option[]> }) {
  const explicit = field.source ? supplied[field.source] : undefined;
  const [options, setOptions] = useState<Option[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!field.source || explicit) return;
    const source = field.source;
    let active = true;
    async function load() {
      const records: Row[] = [];
      for (let page = 1; page <= 15; page++) {
        const result = await api<Row[]>(source + "?page=" + page);
        records.push(...result);
        if (result.length < 30) break;
      }
      if (active) setOptions(records.map(row => ({ id: String(row.id), label: rowLabel(row) })));
    }
    void load().catch(e => { if (active) setError((e as Error).message); });
    return () => { active = false; };
  }, [field.source, explicit]);
  const available = explicit ?? options;
  const multiple = field.type === "refs";
  const selectedValue = multiple ? (Array.isArray(value) ? value.map(String) : []) : String(value || "");
  return <label>{field.label}<select multiple={multiple} required={field.required} value={selectedValue} onChange={event => onChange(multiple ? Array.from(event.currentTarget.selectedOptions).map(option => option.value) : event.currentTarget.value)}>
    {!multiple && <option value="">Choose…</option>}{!multiple && selectedValue && !available.some(item => item.id === selectedValue) && <option value={selectedValue}>{selectedValue}</option>}
    {available.map(option => <option value={option.id} key={option.id}>{option.label}</option>)}</select>{error && <small role="alert">{error}</small>}</label>;
}

function ImageField({ field, value, onChange }: { field: Field; value: unknown; onChange: (value: unknown) => void }) {
  const [status, setStatus] = useState("");
  async function upload(file: File) {
    if (file.size > 2_000_000) { setStatus("Image must be under 2 MB."); return; }
    setStatus("Uploading…");
    const reader = new FileReader();
    reader.onerror = () => setStatus("The file could not be read.");
    reader.onload = async () => {
      try {
        const image = await api<{ url: string }>("admin/images", "POST", { image: reader.result });
        onChange(image.url); setStatus("Image uploaded.");
      } catch (error) { setStatus((error as Error).message); }
    };
    reader.readAsDataURL(file);
  }
  return <div className="field-group"><label>{field.label}<input value={String(value || "")} onChange={event => onChange(event.target.value)} required={field.required}/></label>
    <label>Upload PNG, JPEG, or WebP<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => { const file = event.target.files?.[0]; if (file) void upload(file); }}/></label><span role="status">{status}</span></div>;
}

function Inputs({ fields, value, update, choices }: { fields: Field[]; value: Row; update: (key: string, value: unknown) => void; choices: Record<string, Option[]> }) {
  return <>{fields.map(field => {
    const current = value[field.key];
    const set = (value: unknown) => update(field.key, value);
    if (field.type === "ref" || field.type === "refs") return <Reference field={field} value={current} onChange={set} supplied={choices} key={field.key}/>;
    if (field.type === "image") return <ImageField field={field} value={current} onChange={set} key={field.key}/>;
    if (field.type === "list") {
      const rows = entries(current);
      const children = field.children || [];
      return <fieldset className="repeat" key={field.key}><legend>{field.label}</legend>{rows.map((row, index) =>
        <div key={index} className="repeat-row"><div className="field-grid"><Inputs fields={children} value={row} choices={choices} update={(key, value) => set(rows.map((item, i) => i === index ? { ...item, [key]: value } : item))}/></div>
          <button className="secondary" type="button" onClick={() => set(rows.filter((_, i) => i !== index))}>Remove line</button></div>)}
        <button className="secondary" type="button" onClick={() => set([...rows, initial(children,{})])}>Add line</button></fieldset>;
    }
    if (field.type === "yes") return <label className="checkbox" key={field.key}><input type="checkbox" checked={current === true} onChange={event => set(event.target.checked)}/>{field.label}</label>;
    if (field.type === "long") return <label key={field.key}>{field.label}<textarea value={String(current ?? "")} onChange={event => set(event.target.value)} required={field.required}/></label>;
    if (field.type === "select") return <label key={field.key}>{field.label}<select value={String(current ?? "")} required={field.required} onChange={event => set(event.target.value)}><option value="">Choose…</option>{field.choices?.map(option => <option key={option} value={option}>{option.replaceAll("_"," ")}</option>)}</select></label>;
    const type = field.type === "number" ? "number" : field.type === "date" ? "datetime-local" : "text";
    return <label key={field.key}>{field.label}<input type={type} inputMode={field.type === "decimal" ? "decimal" : undefined} value={String(current ?? "")} onChange={event => set(event.target.value)} required={field.required}/></label>;
  })}</>;
}

export function Editor({ title, fields, record = {}, choices = {}, action, done, button = "Save" }: { title: string; fields: Field[]; record?: Row; choices?: Record<string, Option[]>; action: (data: Row) => Promise<unknown>; done: (result: unknown) => void; button?: string }) {
  const [value, setValue] = useState(() => initial(fields, record));
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setMessage("");
    try { done(await action(encode(fields, value))); setMessage("Saved."); }
    catch (error) { setMessage((error as Error).message); }
    finally { setPending(false); }
  }
  return <form className="panel editor" onSubmit={submit}><h3>{title}</h3><div className="field-grid"><Inputs fields={fields} value={value} choices={choices} update={(key, value) => setValue(previous => ({ ...previous, [key]: value }))}/></div><div className="actions"><button disabled={pending}>{pending ? "Saving…" : button}</button><span aria-live="polite">{message}</span></div></form>;
}

export function resolve(row: Row, path: string) {
  const [head, tail] = path.split(".");
  return tail ? object(row[head])[tail] : row[head];
}
export function label(key: string) { return key.replace(".", " ").replace(/([a-z])([A-Z])/g,"$1 $2").replace(/^./, c => c.toUpperCase()); }
export function Table({ rows, columns, select }: { rows: Row[]; columns: string[]; select?: (row: Row) => void }) {
  if (!rows.length) return <p className="panel empty">No records found.</p>;
  return <div className="table-wrap panel"><table><thead><tr>{columns.map(key => <th key={key}>{label(key)}</th>)}{select && <th scope="col">Record</th>}</tr></thead><tbody>{rows.map((row, index) => <tr key={String(row.id ?? row.number ?? index)}>
    {columns.map(key => <td key={key}>{key === "status" ? <span className="status">{display(resolve(row,key)).replaceAll("_"," ")}</span> : display(resolve(row,key))}</td>)}
    {select && <td><button className="secondary compact" type="button" onClick={() => select(row)}>Open</button></td>}</tr>)}</tbody></table></div>;
}
