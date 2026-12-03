export function apiUrl(relativePath: string) {
  const binding = process.env.API_SERVICE_URL;
  const fallback = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL;
  if (!binding && !fallback && process.env.VERCEL === "1") {
    throw new Error("The API service binding is unavailable.");
  }
  const base = new URL(binding || fallback || "http://localhost:4000/api/v1");
  base.pathname = base.pathname.replace(/\/+$/, "") + (binding ? "/api/v1/" : "/");
  return new URL(relativePath, base);
}
