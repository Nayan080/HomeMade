import { CanActivate, Controller, Body, Delete, ExecutionContext, ForbiddenException, Get, Inject, Injectable, Param, Patch, Post, Req, Res, SetMetadata, UnauthorizedException, createParamDecorator } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { Throttle } from "@nestjs/throttler";
import type { Prisma } from "@prisma/client";
import { hash, compare } from "bcryptjs";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import { CONFIG, type Config } from "./config";
import { Database } from "./db";
import { address, email, id, name, validate } from "./validation";

export const Public = () => SetMetadata("public", true);
export const RequirePermission = (permission: string) => SetMetadata("permission", permission);
export const userFields = { id: true, email: true, name: true, phone: true, verifiedAt: true, createdAt: true } as const;
export type Actor = { id: string; email: string; name: string; verifiedAt: Date | null; permissions: string[] };
type Signed = { sub: string; sid: string; kind: "access" | "refresh"; nonce?: string };
type AuthRequest = Request & { actor: Actor };
export const Current = createParamDecorator((_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<AuthRequest>().actor);
const password = z.string().min(12).max(72).refine(value => Buffer.byteLength(value) <= 72, "Password exceeds 72 bytes");
const tokenValue = z.string().regex(/^[\da-f]{64}$/);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

@Injectable()
export class Identity {
  constructor(@Inject(Database) private db: Database, @Inject(JwtService) private jwt: JwtService, @Inject(CONFIG) private env: Config) {}

  async who(userId: string): Promise<Actor | null> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { ...userFields, blocked: true, roles: { include: { role: { include: { permissions: true } } } } },
    });
    if (!user || user.blocked) return null;
    return { id: user.id, name: user.name, email: user.email, verifiedAt: user.verifiedAt, permissions: [...new Set(user.roles.flatMap(role => role.role.permissions.map(p => p.permissionKey)))] };
  }

  private async read(token: unknown, kind: Signed["kind"]) {
    if (typeof token !== "string") throw new UnauthorizedException();
    try {
      const value = await this.jwt.verifyAsync<Signed>(token, {
        secret: kind === "access" ? this.env.JWT_ACCESS_SECRET : this.env.JWT_REFRESH_SECRET,
        issuer: "nanis-nuskha", audience: "nani-web", algorithms: ["HS256"],
      });
      if (value.kind !== kind || !value.sid || !value.sub) throw new Error();
      return value;
    } catch {
      throw new UnauthorizedException("Session expired. Sign in to continue.");
    }
  }

  async authenticate(request: Request) {
    const payload = await this.read(request.cookies?.nani_access, "access");
    const live = await this.db.refreshToken.findFirst({ where: { id: payload.sid, userId: payload.sub, revokedAt: null, expiresAt: { gt: new Date() } } });
    const actor = live ? await this.who(payload.sub) : null;
    if (!actor) throw new UnauthorizedException();
    return actor;
  }

  private sign(sub: string, sid: string, kind: Signed["kind"]) {
    return this.jwt.signAsync({ sub, sid, kind, ...(kind === "refresh" && { nonce: randomUUID() }) }, {
      secret: kind === "access" ? this.env.JWT_ACCESS_SECRET : this.env.JWT_REFRESH_SECRET,
      issuer: "nanis-nuskha", audience: "nani-web", algorithm: "HS256", expiresIn: kind === "access" ? "15m" : "14d",
    });
  }

  private cookieOptions() {
    return { httpOnly: true, sameSite: "lax" as const, secure: this.env.NODE_ENV === "production", path: "/" };
  }

  private async setCookies(response: Response, userId: string, sessionId: string, refresh: string) {
    response.cookie("nani_access", await this.sign(userId, sessionId, "access"), { ...this.cookieOptions(), maxAge: 900_000 });
    response.cookie("nani_refresh", refresh, { ...this.cookieOptions(), maxAge: 14 * 86400_000 });
  }

  async register(input: unknown) {
    const data = validate(z.object({ name, email, password }).strict(), input);
    const passwordHash = await hash(data.password, 12);
    const actor = await this.db.$transaction(async tx => {
      const user = await tx.user.create({ data: { name: data.name, email: data.email, passwordHash }, select: userFields });
      const role = await tx.role.findUnique({ where: { name: "CUSTOMER" } });
      if (role) await tx.userRole.create({ data: { userId: user.id, roleId: role.id } });
      await this.issueMail(user.id, "verify", tx);
      return user;
    });
    return actor;
  }

  async login(input: unknown, response: Response) {
    const data = validate(z.object({ email, password: z.string().min(1).max(72), admin: z.boolean().default(false) }).strict(), input);
    const user = await this.db.user.findUnique({ where: { email: data.email } });
    const valid = await compare(data.password, user?.passwordHash ?? "$2b$12$6J43KGKi2vFAU/w/FST.8edOASrcOAp9tGB333T4Qa.IOVth1rXf6");
    const actor = user && valid ? await this.who(user.id) : null;
    if (!actor || (data.admin && !actor.permissions.includes("admin.access"))) throw new UnauthorizedException("Email or password is incorrect.");
    const sid = randomUUID();
    const refresh = await this.sign(actor.id, sid, "refresh");
    await this.db.refreshToken.create({ data: { id: sid, userId: actor.id, tokenHash: digest(refresh), expiresAt: new Date(Date.now() + 14 * 86400_000) } });
    await this.setCookies(response, actor.id, sid, refresh);
    return actor;
  }

  async rotate(request: Request, response: Response) {
    const existing: unknown = request.cookies?.nani_refresh;
    const claims = await this.read(existing, "refresh");
    const actor = await this.who(claims.sub);
    if (!actor || typeof existing !== "string") throw new UnauthorizedException();
    const refresh = await this.sign(actor.id, claims.sid, "refresh");
    const result = await this.db.refreshToken.updateMany({
      where: { id: claims.sid, userId: actor.id, tokenHash: digest(existing), revokedAt: null, expiresAt: { gt: new Date() } },
      data: { tokenHash: digest(refresh) },
    });
    if (result.count !== 1) throw new UnauthorizedException();
    await this.setCookies(response, actor.id, claims.sid, refresh);
    return actor;
  }

  async logout(request: Request, response: Response) {
    const refresh: unknown = request.cookies?.nani_refresh;
    if (typeof refresh === "string") {
      await this.db.refreshToken.updateMany({ where: { tokenHash: digest(refresh), revokedAt: null }, data: { revokedAt: new Date() } });
    }
    response.clearCookie("nani_access", this.cookieOptions());
    response.clearCookie("nani_refresh", this.cookieOptions());
    return { ok: true };
  }

  async forgot(input: unknown) {
    const { email: value } = validate(z.object({ email }).strict(), input);
    const user = await this.db.user.findUnique({ where: { email: value }, select: { id: true, blocked: true } });
    if (user && !user.blocked) await this.issueMail(user.id, "reset");
    return { ok: true };
  }

  async issueMail(userId: string, purpose: "reset" | "verify", client?: Prisma.TransactionClient) {
    const raw = randomBytes(32).toString("hex");
    const tokenHash = digest(raw);
    const expiresAt = new Date(Date.now() + (purpose === "reset" ? 30 : 1440) * 60_000);
    const url = new URL(purpose === "reset" ? "/reset-password" : "/verify-email", this.env.NEXT_PUBLIC_SITE_URL);
    url.hash = raw;
    async function queue(tx: Prisma.TransactionClient) {
      if (purpose === "reset") await tx.passwordResetToken.create({ data: { tokenHash, expiresAt, userId } });
      else await tx.emailVerificationToken.create({ data: { tokenHash, expiresAt, userId } });
      await tx.notification.create({ data: { userId, subject: purpose === "reset" ? "Reset your Nani’s Nuskha password" : "Verify your Nani’s Nuskha email", body: url.toString() } });
    }
    if (client) await queue(client);
    else await this.db.$transaction(queue);
    return { ok: true };
  }

  async consume(input: unknown, purpose: "verify" | "reset") {
    const result = validate(purpose === "reset" ? z.object({ token: tokenValue, password }).strict() : z.object({ token: tokenValue }).strict(), input);
    const passwordHash = "password" in result && typeof result.password === "string" ? await hash(result.password, 12) : undefined;
    await this.db.serial(async tx => {
      const where = { tokenHash: digest(result.token), expiresAt: { gt: new Date() } };
      const record = purpose === "reset" ? await tx.passwordResetToken.findFirst({ where }) : await tx.emailVerificationToken.findFirst({ where });
      if (!record) throw new UnauthorizedException("This link is invalid or expired.");
      if (purpose === "reset") {
        await tx.passwordResetToken.deleteMany({ where: { userId: record.userId } });
        await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
        await tx.refreshToken.updateMany({ where: { userId: record.userId }, data: { revokedAt: new Date() } });
      } else {
        await tx.emailVerificationToken.deleteMany({ where: { userId: record.userId } });
        await tx.user.update({ where: { id: record.userId }, data: { verifiedAt: new Date() } });
      }
    });
    return { ok: true };
  }
}

@Injectable()
export class IdentityGuard implements CanActivate {
  constructor(@Inject(Reflector) private metadata: Reflector, @Inject(Identity) private identity: Identity) {}

  async canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    if (this.metadata.getAllAndOverride<boolean>("public", targets)) return true;
    const request = context.switchToHttp().getRequest<AuthRequest>();
    request.actor = await this.identity.authenticate(request);
    const permission = this.metadata.getAllAndOverride<string>("permission", targets);
    if (permission && !request.actor.permissions.includes(permission)) throw new ForbiddenException();
    return true;
  }
}

@Throttle({ default: { limit: 12, ttl: 60_000 } })
@Controller("auth")
export class AuthController {
  constructor(@Inject(Identity) private auth: Identity) {}
  @Public() @Post("register") register(@Body() body: unknown) { return this.auth.register(body); }
  @Public() @Post("login") login(@Body() body: unknown, @Res({ passthrough: true }) res: Response) { return this.auth.login(body, res); }
  @Public() @Post("refresh") refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.auth.rotate(req, res); }
  @Public() @Post("logout") logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.auth.logout(req, res); }
  @Public() @Post("forgot-password") forgot(@Body() body: unknown) { return this.auth.forgot(body); }
  @Public() @Post("reset-password") reset(@Body() body: unknown) { return this.auth.consume(body, "reset"); }
  @Public() @Post("verify-email") verify(@Body() body: unknown) { return this.auth.consume(body, "verify"); }
  @Post("resend-verification") resend(@Current() actor: Actor) { return actor.verifiedAt ? { ok: true } : this.auth.issueMail(actor.id, "verify"); }
  @Get("me") me(@Current() actor: Actor) { return actor; }
}

@Controller("account")
export class AccountController {
  constructor(@Inject(Database) private db: Database) {}
  @Get() profile(@Current() actor: Actor) { return this.db.user.findUniqueOrThrow({ where: { id: actor.id }, select: userFields }); }

  @Patch() update(@Current() actor: Actor, @Body() input: unknown) {
    return this.db.user.update({ where: { id: actor.id }, data: validate(z.object({ name, phone: address.shape.phone.nullable() }).strict(), input), select: userFields });
  }

  @Get("addresses") addresses(@Current() actor: Actor) { return this.db.address.findMany({ where: { userId: actor.id }, orderBy: { id: "asc" } }); }
  @Post("addresses") create(@Current() actor: Actor, @Body() input: unknown) {
    return this.db.address.create({ data: { userId: actor.id, ...validate(address, input) } });
  }
  @Patch("addresses/:id") updateAddress(@Current() actor: Actor, @Param("id") addressId: string, @Body() input: unknown) {
    return this.db.address.update({ where: { id: validate(id, addressId), userId: actor.id }, data: validate(address, input) });
  }
  @Delete("addresses/:id") remove(@Current() actor: Actor, @Param("id") addressId: string) {
    return this.db.address.delete({ where: { id: validate(id, addressId), userId: actor.id } }).then(() => ({ ok: true }));
  }
}
