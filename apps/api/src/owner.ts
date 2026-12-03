import { Body, ConflictException, Controller, Get, Inject, Param, Patch, Post, Query } from "@nestjs/common";
import { hash } from "bcryptjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { Current, Identity, RequirePermission, type Actor } from "./auth";
import { audit, Database } from "./db";
import { email, id, name, pagination, validate } from "./validation";

export const staffRoles = ["CATALOG", "FULFILLMENT", "OPERATIONS", "WHOLESALE", "CONTENT"] as const;
const ownerRoles = {
  CATALOG: ["catalog.manage"],
  FULFILLMENT: ["orders.manage", "customers.manage"],
  OPERATIONS: ["operations.manage"],
  WHOLESALE: ["wholesale.manage"],
  CONTENT: ["content.manage"],
};
const officePermissions = ["admin.access","reports.read","settings.manage","staff.manage",...Object.values(ownerRoles).flat()];
export const roles = {
  CUSTOMER: [],
  OWNER: officePermissions,
  ...Object.fromEntries(staffRoles.map(role => [role, ["admin.access", ...ownerRoles[role]]])),
};
const staffFilter = { some: { role: { name: { in: [...staffRoles] } } }, none: { role: { name: "OWNER" } } };
const staffSelect = { id: true, name: true, email: true, blocked: true, createdAt: true, roles: { include: { role: { select: { name: true } } } } } as const;
const pageSize = 30;

@Controller("admin")
export class OwnerController {
  constructor(@Inject(Database) private db: Database, @Inject(Identity) private identity: Identity) {}
  @Get("staff") @RequirePermission("staff.manage")
  staff(@Query() raw: unknown) {
    const { page } = validate(pagination, raw);
    return this.db.user.findMany({ where: { roles: staffFilter }, select: staffSelect, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize });
  }

  @Post("staff") @RequirePermission("staff.manage")
  async create(@Current() actor: Actor, @Body() input: unknown) {
    const { name: staffName, email: staffEmail, role } = validate(z.object({ name, email, role: z.enum(staffRoles) }).strict(), input);
    const passwordHash = await hash(randomBytes(36).toString("base64url"), 12);
    const user = await this.db.serial(async tx => {
      const selected = await tx.role.findUniqueOrThrow({ where: { name: role } });
      const user = await tx.user.create({ data: { name: staffName, email: staffEmail, passwordHash, roles: { create: { roleId: selected.id } } }, select: { id: true } });
      await audit(tx, actor.id, "staff.create", user.id, { role });
      await this.identity.issueMail(user.id, "reset", tx);
      return user;
    });
    return user;
  }

  @Patch("staff/:id") @RequirePermission("staff.manage")
  update(@Current() actor: Actor, @Param("id") raw: string, @Body() input: unknown) {
    const key = validate(id, raw);
    const data = validate(z.object({ blocked: z.boolean().optional(), role: z.enum(staffRoles).optional() }).strict(), input);
    return this.db.serial(async tx => {
      const user = await tx.user.findFirstOrThrow({ where: { id: key, roles: staffFilter } });
      if (data.blocked !== undefined) await tx.user.update({ where: { id: key }, data: { blocked: data.blocked } });
      if (data.blocked || data.role) await tx.refreshToken.updateMany({ where: { userId: key, revokedAt: null }, data: { revokedAt: new Date() } });
      if (data.role) {
        const selected = await tx.role.findUniqueOrThrow({ where: { name: data.role } });
        await tx.userRole.deleteMany({ where: { userId: key, role: { name: { in: [...staffRoles] } } } });
        await tx.userRole.create({ data: { userId: key, roleId: selected.id } });
      }
      await audit(tx, actor.id, "staff.update", user.id, { blocked: data.blocked ?? null, role: data.role ?? null });
      return { ok: true };
    });
  }

  @Get("enquiries") @RequirePermission("content.manage")
  enquiries(@Query() raw: unknown) {
    const { page } = validate(pagination, raw);
    return this.db.contactEnquiry.findMany({ orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize });
  }

  @Patch("enquiries/:id") @RequirePermission("content.manage")
  resolve(@Current() actor: Actor, @Param("id") key: string, @Body() input: unknown) {
    const data = validate(z.object({ resolved: z.boolean() }).strict(), input);
    return this.db.serial(async tx => {
      const row = await tx.contactEnquiry.update({ where: { id: validate(id, key) }, data });
      await audit(tx, actor.id, "enquiry.resolve", key, data);
      return row;
    });
  }

  @Get("newsletter") @RequirePermission("content.manage")
  newsletter(@Query() raw: unknown) {
    const { page } = validate(pagination, raw);
    return this.db.newsletterSubscriber.findMany({ orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize });
  }

  @Get("audit") @RequirePermission("staff.manage")
  history(@Query() raw: unknown) {
    const { page } = validate(pagination, raw);
    return this.db.auditLog.findMany({ orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize,
      include: { actor: { select: { email: true } } } });
  }

  @Patch("operations/lots/:id/block") @RequirePermission("operations.manage")
  lot(@Current() actor: Actor, @Param("id") key: string, @Body() input: unknown) {
    const data = validate(z.object({ blocked: z.boolean(), reason: name }).strict(), input);
    return this.db.serial(async tx => {
      await tx.rawMaterialLot.update({ where: { id: validate(id, key) }, data: { blocked: data.blocked } });
      await audit(tx, actor.id, "inventory.lot-eligibility", key, data);
      return { ok: true };
    });
  }

  @Patch("operations/purchases/:id/cancel") @RequirePermission("operations.manage")
  purchase(@Current() actor: Actor, @Param("id") key: string) {
    return this.db.serial(async tx => {
      const result = await tx.purchaseOrder.updateMany({ where: { id: validate(id,key), status: "OPEN", receipts: { none: {} }, payments: { none: {} } }, data: { status: "CANCELLED" } });
      if (!result.count) throw new ConflictException("Only open purchases without receipts or payments can be cancelled.");
      await audit(tx, actor.id, "procurement.cancel", key);
      return { ok: true };
    });
  }
}
