import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import Redis from "ioredis";
import { Commerce } from "./commerce";
import { loadConfig } from "./config";
import { Database } from "./db";

const logger = new Logger("Worker");

async function start() {
  const env = loadConfig();
  if (!env.REDIS_URL) throw new Error("REDIS_URL is required for the worker");
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  const db = new Database();
  const commerce = new Commerce(db, env);
  const queue = new Queue("nani-operations", { connection });
  const worker = new Worker("nani-operations", async job => {
    if (job.name === "expire") return commerce.expire();
    if (!env.ZOHO_MAIL_API_KEY) return;
    const cutoff = new Date(Date.now() - 86400_000);
    const notifications = await db.notification.findMany({ where: { sentAt: null, createdAt: { gt: cutoff }, user: { blocked: false } }, include: { user: { select: { email: true } } }, orderBy: { createdAt: "asc" }, take: 25 });
    for (const item of notifications) {
      if (item.subject.startsWith("Reset your") && Date.now() - item.createdAt.getTime() > 30 * 60_000) continue;
      const response = await fetch(env.ZOHO_MAIL_URL, {
        method: "POST", signal: AbortSignal.timeout(10_000), headers: { Authorization: "Zoho-enczapikey " + env.ZOHO_MAIL_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ from: { address: env.ZOHO_MAIL_FROM }, to: [{ email_address: { address: item.user.email } }], subject: item.subject, textbody: item.body }),
      });
      if (!response.ok) throw new Error("Email provider rejected a queued message");
      const sensitive = item.subject.startsWith("Reset your") || item.subject.startsWith("Verify your");
      await db.notification.update({ where: { id: item.id }, data: { sentAt: new Date(), ...(sensitive && { body: "Account link sent." }) } });
    }
  }, { connection, concurrency: 1 });
  worker.on("failed", job => logger.error({ event: "worker.job_failed", name: job?.name }));
  worker.on("error", () => logger.error({ event: "worker.connection_error" }));
  connection.on("error", () => logger.error({ event: "redis.connection_error" }));
  const defaults = { opts: { removeOnComplete: 25, removeOnFail: 50 } };
  await queue.upsertJobScheduler("expire-orders", { every: 60_000 }, { name: "expire", ...defaults });
  await queue.upsertJobScheduler("deliver-email", { every: 30_000 }, { name: "mail", ...defaults });
  const shutdown = async () => {
    await worker.close();
    await queue.close();
    await connection.quit();
    await db.$disconnect();
  };
  process.once("SIGTERM", () => void shutdown());
  process.once("SIGINT", () => void shutdown());
  logger.log({ event: "worker.running" });
}
void start().catch(() => {
  logger.error({ event: "worker.startup_failed" });
  process.exit(1);
});
