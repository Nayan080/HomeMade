import { config as dotenv } from "dotenv";
import { resolve } from "node:path";
import { z } from "zod";

dotenv({ path: resolve(__dirname, process.env.NODE_ENV === "production" ? "../../../../.env" : "../../..", ".env") });
dotenv({ path: resolve(process.cwd(), "../../.env") });
dotenv();

const optional = z.string().default("");
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().regex(/^postgres(?:ql)?:\/\//),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  REDIS_URL: optional,
  NEXT_PUBLIC_SITE_URL: z.string().url().default("http://localhost:3000"),
  ADMIN_URL: z.string().url().default("http://localhost:3001"),
  ENABLE_PAYMENT_SIMULATOR: z.enum(["true", "false"]).default("false"),
  RAZORPAY_KEY_ID: optional, RAZORPAY_KEY_SECRET: optional, RAZORPAY_WEBHOOK_SECRET: optional,
  SHIPROCKET_EMAIL: optional, SHIPROCKET_PASSWORD: optional, SHIPROCKET_WEBHOOK_SECRET: optional,
  SHIPROCKET_PICKUP_LOCATION: optional,
  CLOUDINARY_CLOUD_NAME: optional, CLOUDINARY_API_KEY: optional, CLOUDINARY_API_SECRET: optional,
  ZOHO_MAIL_API_KEY: optional, ZOHO_MAIL_FROM: optional,
  ZOHO_MAIL_URL: z.string().url().default("https://api.zeptomail.in/v1.1/email"),
  SENTRY_DSN: optional,
});

export function loadConfig() {
  const result = schema.safeParse(process.env);
  if (!result.success) throw new Error("Invalid configuration for " + result.error.issues.map(issue => issue.path.join(".")).join(", "));
  const env = result.data;
  if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) throw new Error("Use separate JWT secrets");
  if (env.NODE_ENV === "production" && env.ENABLE_PAYMENT_SIMULATOR === "true") throw new Error("Payment simulation is disabled in production");
  if (env.NODE_ENV === "production" && [env.NEXT_PUBLIC_SITE_URL, env.ADMIN_URL].some(url => new URL(url).protocol !== "https:")) {
    throw new Error("Production storefront and admin origins require HTTPS");
  }
  for (const group of [
    [env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET, env.RAZORPAY_WEBHOOK_SECRET],
    [env.SHIPROCKET_EMAIL, env.SHIPROCKET_PASSWORD, env.SHIPROCKET_PICKUP_LOCATION, env.SHIPROCKET_WEBHOOK_SECRET],
    [env.CLOUDINARY_CLOUD_NAME, env.CLOUDINARY_API_KEY, env.CLOUDINARY_API_SECRET],
    [env.ZOHO_MAIL_API_KEY, env.ZOHO_MAIL_FROM],
  ]) {
    if (group.some(Boolean) && !group.every(Boolean)) throw new Error("An external provider has a partial configuration");
  }
  return env;
}
export const CONFIG = Symbol("CONFIG");
export type Config = ReturnType<typeof loadConfig>;
