import "reflect-metadata";
import { ArgumentsHost, Catch, Controller, Get, HttpException, Inject, Logger, Module, type ExceptionFilter } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Prisma } from "@prisma/client";
import * as Sentry from "@sentry/node";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import type { NextFunction, Request, Response } from "express";
import { IdentityGuard, Public } from "./auth";
import { loadConfig } from "./config";
import { Database } from "./db";
import { AdministrationModule, CommerceModule, FulfillmentModule, IdentityModule, InfrastructureModule, ManufacturingModule, PaymentModule, WholesaleModule } from "./modules";

const logger = new Logger("API");
const env = loadConfig();

@Catch()
class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof HttpException) {
      const body = error.getResponse();
      response.status(error.getStatus()).json(typeof body === "string" ? { message: body } : body);
    } else if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2003", "P2025"].includes(error.code)) {
      const status = error.code === "P2025" ? 404 : 409;
      response.status(status).json({ message: status === 404 ? "The requested record could not be found." : "The record conflicts with existing data." });
    } else {
      const kind = error instanceof Error ? error.name : "Unknown";
      logger.error({ event: "request.failed", kind });
      Sentry.captureMessage("Unexpected API failure: " + kind, "error");
      response.status(500).json({ message: "Something went wrong. Please try again." });
    }
  }
}

@Controller("health")
@Public()
class HealthController {
  constructor(@Inject(Database) private db: Database) {}
  @Get() async health() { await this.db.$queryRaw`SELECT 1`; return { ok: true }; }
}

@Module({
  imports: [InfrastructureModule, IdentityModule, CommerceModule, PaymentModule, FulfillmentModule, ManufacturingModule,
    WholesaleModule, AdministrationModule, ThrottlerModule.forRoot([{ ttl: 60_000, limit: 180 }])],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }, { provide: APP_GUARD, useClass: IdentityGuard }],
})
class AppModule {}

async function main() {
  if (env.SENTRY_DSN) Sentry.init({ dsn: env.SENTRY_DSN, sendDefaultPii: false, defaultIntegrations: false });
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true, logger: new (await import("@nestjs/common")).ConsoleLogger({ json: true }) });
  if (env.TRUST_PROXY_HOPS) app.set("trust proxy", env.TRUST_PROXY_HOPS);
  app.useBodyParser("json", { limit: "3mb" });
  app.enableShutdownHooks();
  app.setGlobalPrefix("api/v1");
  const origins = [env.NEXT_PUBLIC_SITE_URL, env.ADMIN_URL].map(value => new URL(value).origin);
  app.enableCors({ origin: origins, credentials: true, allowedHeaders: ["content-type", "x-nani-web"], methods: ["GET","POST","PATCH","PUT","DELETE","OPTIONS"] });
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cookieParser());
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    if (["GET", "HEAD", "OPTIONS"].includes(req.method) || req.path.startsWith("/api/v1/webhooks/")) return next();
    const origin = req.get("origin");
    if (req.get("x-nani-web") !== "1" || (origin && !origins.includes(origin))) {
      res.status(403).json({ message: "Invalid request origin." });
      return;
    }
    next();
  });
  app.useGlobalFilters(new ErrorFilter());
  if (env.NODE_ENV !== "production") {
    const configuration = new DocumentBuilder().setTitle("Nani’s Nuskha API").setVersion("1.0").addCookieAuth("nani_access").build();
    SwaggerModule.setup("api/docs", app, () => SwaggerModule.createDocument(app, configuration));
  }
  await app.listen(env.PORT, "0.0.0.0");
  logger.log({ event: "api.listening", port: env.PORT });
}
void main().catch(() => {
  logger.error({ event: "api.startup_failed" });
  process.exitCode = 1;
});
