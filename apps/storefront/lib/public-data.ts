import { connection } from "next/server";
import { apiUrl } from "../../../shared/api-upstream";

export async function publicData<T>(path: string): Promise<T | null> {
  // Service bindings are injected for requests, after the Next.js build.
  await connection();
  try {
    const response = await fetch(apiUrl(path), { cache: "no-store", signal: AbortSignal.timeout(3500) });
    return response.ok ? await response.json() as T : null;
  } catch {
    return null;
  }
}
