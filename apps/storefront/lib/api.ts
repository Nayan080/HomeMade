export type Variant = { id: string; sku: string; label: string; grams: number; mrp: string; retail: string; available: number };
export type Product = {
  id: string; slug: string; name: string; description: string; ingredients: string; allergens: string; nutrition: string;
  storage: string; manufacturing: string; shelfDays: number; seoTitle?: string; seoDescription?: string;
  category: Category; images: { url: string; alt: string }[]; variants: Variant[]; attributes: { name: string; value: string }[];
};
export type Category = { id: string; slug: string; name: string; description: string; imageUrl?: string };
export type HomeContent = {
  banners: { slot: string; title: string; body: string; imageUrl?: string; link?: string }[];
  testimonials: { id: string; name: string; body: string }[];
  faqs: { id: string; question: string; answer: string }[];
  settings: { businessName: string; contactEmail: string; phone: string; instagram: string; fssai: string; maintenance: boolean };
};
export type List = { items: Product[]; total: number; page: number; pageSize: number };
export const rupees = (amount: string | number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(Number(amount));
export const inIndia = (date: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(date));

export async function publicData<T>(path: string): Promise<T | null> {
  try {
    const base = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1";
    const response = await fetch(base + "/" + path, { cache: "no-store", signal: AbortSignal.timeout(3500) });
    return response.ok ? await response.json() as T : null;
  } catch {
    return null;
  }
}

let refresh: Promise<boolean> | undefined;
async function request(path: string, method: string, body?: unknown) {
  return fetch("/api/shop/" + path, { method, credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", "X-Nani-Web": "1" }, body: body === undefined ? undefined : JSON.stringify(body) });
}
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let response = await request(path, method, body);
  if (response.status === 401 && !["auth/login", "auth/refresh", "auth/register", "auth/reset-password", "auth/verify-email"].includes(path)) {
    refresh ??= request("auth/refresh", "POST").then(result => result.ok).finally(() => { refresh = undefined; });
    if (await refresh) response = await request(path, method, body);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, data.message || "We couldn’t complete that request. Please try again.");
  return data as T;
}
