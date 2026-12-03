import { existsSync, mkdirSync, mkdtempSync, renameSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const temp = join(root, ".local-tmp");
mkdirSync(temp, { recursive: true });
const previousInstall = mkdtempSync(join(temp, "vercel-api-install-"));

// Vercel installs the workspace before building the service. Move that generated
// layout aside so pnpm can recreate it from the lockfile with the hoisted linker.
for (const [path, name] of [
  [join(root, "node_modules"), "workspace"],
  [join(root, "apps", "api", "node_modules"), "api"],
]) {
  if (existsSync(path)) renameSync(path, join(previousInstall, name));
}
