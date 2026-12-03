import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const temp = join(root, ".local-tmp");
mkdirSync(temp, { recursive: true });
const staging = mkdtempSync(join(temp, "vercel-api-install-"));

// Use the workspace lockfile to install regular package directories for the API.
// Vercel also builds the frontends from the original workspace install.
for (const path of [
  "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml",
  "apps/api/package.json", "apps/admin/package.json", "apps/storefront/package.json",
]) {
  const target = join(staging, path);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(root, path), target);
}

const install = spawnSync("pnpm", ["--config.node-linker=hoisted", "install", "--frozen-lockfile", "--filter", "@nani/api..."], {
  cwd: staging, shell: process.platform === "win32", stdio: "inherit",
});
if (install.error) throw install.error;
if (install.status !== 0) process.exit(install.status ?? 1);

const stagedModules = join(staging, "node_modules");
for (const path of ["@nestjs/jwt", "@sentry/conventions", "prisma", "typescript"]) {
  if (!existsSync(join(stagedModules, path))) throw new Error(`Staged dependency is missing: ${path}`);
}

const apiModules = join(root, "apps", "api", "node_modules");
const previous = join(staging, "previous-api-modules");
if (existsSync(apiModules)) renameSync(apiModules, previous);
try {
  renameSync(stagedModules, apiModules);
} catch (error) {
  if (existsSync(previous)) renameSync(previous, apiModules);
  throw error;
}
