import { proxyApi } from "../../../../../../shared/api-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export { proxyApi as GET, proxyApi as HEAD, proxyApi as POST, proxyApi as PUT, proxyApi as PATCH, proxyApi as DELETE };
