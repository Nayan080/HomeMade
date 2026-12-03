import { Injectable, ServiceUnavailableException, type OnModuleDestroy } from "@nestjs/common";
import { Prisma, PrismaClient } from "@prisma/client";

@Injectable()
export class Database extends PrismaClient implements OnModuleDestroy {
  async onModuleDestroy() {
    await this.$disconnect();
  }

  async serial<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        return await this.$transaction(operation, { isolationLevel: "Serializable", timeout: 12_000 });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2034") throw error;
        if (attempt === 3) throw new ServiceUnavailableException("The records changed concurrently. Please retry.");
        await new Promise(resolve => setTimeout(resolve, 15 * (attempt + 1)));
      }
    }
    throw new ServiceUnavailableException();
  }
}

export function audit(tx: Prisma.TransactionClient, actorId: string, action: string, entityId: string, detail?: Prisma.InputJsonValue) {
  return tx.auditLog.create({ data: { actorId, action, entityId, detail } });
}
