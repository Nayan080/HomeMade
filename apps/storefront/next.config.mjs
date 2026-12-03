import { fileURLToPath } from "node:url";

const nextConfig = {
  poweredByHeader: false,
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  distDir: process.env.NEXT_BUILD_DIR || ".next",
  experimental: { cpus: 2 },
};
export default nextConfig;
