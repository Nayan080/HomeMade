import { apiUrl } from "./api-upstream";

const requestHeaders = ["accept", "content-type", "cookie", "origin", "x-nani-web"];
const responseHeaders = ["content-disposition", "content-type", "retry-after", "x-content-type-options"];

export async function proxyApi(request: Request, { params }: { params: Promise<{ segments: string[] }> }) {
  const { segments } = await params;
  if (!segments.length || segments.some(segment => !/^[a-z0-9_-]+$/i.test(segment))) {
    return Response.json({ message: "The API path is invalid." }, { status: 404 });
  }

  const headers = new Headers();
  for (const name of requestHeaders) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }

  try {
    const upstream = await fetch(apiUrl(segments.join("/") + new URL(request.url).search), {
      method: request.method,
      headers,
      body: request.body ? await request.arrayBuffer() : undefined,
      redirect: "error",
      cache: "no-store",
      signal: request.signal,
    });
    const response = new Headers({ "cache-control": "no-store" });
    for (const name of responseHeaders) {
      const value = upstream.headers.get(name);
      if (value !== null) response.set(name, value);
    }
    for (const cookie of upstream.headers.getSetCookie()) response.append("set-cookie", cookie);
    return new Response(upstream.body, { status: upstream.status, headers: response });
  } catch {
    return Response.json({ message: "The API is temporarily unavailable." }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
