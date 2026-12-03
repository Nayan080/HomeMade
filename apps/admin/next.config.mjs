import { fileURLToPath } from "node:url";

const upstream = process.env.API_INTERNAL_URL || "http://localhost:4000/api/v1";
const nextConfig = {
  poweredByHeader: false,
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  distDir: process.env.NEXT_BUILD_DIR || ".next",
  experimental: { cpus: 2 },
  async rewrites() {
    return [{ source: "/api/shop/:path*", destination: upstream + "/:path*" }];
  }
};
export default nextConfig;
