export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
let refresh: Promise<boolean> | undefined;
const request = (path: string, method = "GET", body?: unknown) => fetch("/admin/api/shop/" + path, { method, credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", "X-Nani-Web": "1" }, body: body === undefined ? undefined : JSON.stringify(body) });
export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let response = await request(path, method, body);
  if (response.status === 401 && path !== "auth/login") {
    refresh ??= request("auth/refresh", "POST").then(result => result.ok).finally(() => { refresh = undefined; });
    if (await refresh) response = await request(path, method, body);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, data.message || "The request failed. Please try again.");
  return data as T;
}
export async function downloadReport(report: string) {
  let response = await request("admin/reports/" + report);
  if (response.status === 401 && await request("auth/refresh", "POST").then(result => result.ok)) response = await request("admin/reports/" + report);
  if (!response.ok) throw new ApiError(response.status, "The report could not be downloaded.");
  const target = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = target;
  link.download = report + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(target), 10_000);
}
export const currency = (amount: unknown) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(amount || 0));
export const formattedDate = (date: unknown) => typeof date === "string" ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(date)) : "—";
export type Row = Record<string, unknown>;
export const entries = (value: unknown): Row[] => Array.isArray(value) ? value as Row[] : [];
export const object = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
export function display(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) return formattedDate(value);
  if (typeof value === "string" || typeof value === "number") return String(value);
  return "—";
}
