import { Global, Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AccountController, AuthController, Identity } from "./auth";
import { AdminController } from "./admin";
import { CatalogController, Commerce, CommerceController, ContentController } from "./commerce";
import { CONFIG, loadConfig } from "./config";
import { Database } from "./db";
import { FulfillmentController, Shipping } from "./fulfillment";
import { Manufacturing, ManufacturingController } from "./manufacturing";
import { OwnerController } from "./owner";
import { PaymentController, Payments } from "./payments";
import { AdminWholesaleController, Wholesale, WholesaleController } from "./wholesale";

@Global()
@Module({ providers: [Database, { provide: CONFIG, useFactory: loadConfig }], exports: [Database, CONFIG] })
export class InfrastructureModule {}

@Module({ imports: [JwtModule.register({})], controllers: [AuthController, AccountController], providers: [Identity], exports: [Identity] })
export class IdentityModule {}

@Module({ controllers: [CatalogController, CommerceController, ContentController], providers: [Commerce], exports: [Commerce] })
export class CommerceModule {}

@Module({ controllers: [PaymentController], providers: [Payments] })
export class PaymentModule {}

@Module({ imports: [CommerceModule], controllers: [FulfillmentController], providers: [Shipping] })
export class FulfillmentModule {}

@Module({ controllers: [ManufacturingController], providers: [Manufacturing] })
export class ManufacturingModule {}

@Module({ controllers: [WholesaleController, AdminWholesaleController], providers: [Wholesale] })
export class WholesaleModule {}

@Module({ imports: [IdentityModule, CommerceModule], controllers: [AdminController, OwnerController] })
export class AdministrationModule {}
