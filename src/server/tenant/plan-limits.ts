import { prisma } from "@/lib/prisma";
import { ForbiddenError, type TenantContext } from "./context";

/**
 * Controle automático de limites por plano.
 *
 * Antes de criar mesas, usuários ou produtos, chame o assert correspondente.
 * Lança ForbiddenError se o limite do plano contratado for atingido.
 */

async function getActivePlan(companyId: string) {
  const sub = await prisma.subscription.findUnique({
    where: { companyId },
    include: { plan: true },
  });

  if (!sub) {
    throw new ForbiddenError("Empresa sem assinatura.");
  }

  // Permite operar em TRIAL e ACTIVE. Demais status bloqueiam criação.
  const operational = sub.status === "TRIAL" || sub.status === "ACTIVE";
  if (!operational) {
    throw new ForbiddenError(
      `Assinatura ${sub.status.toLowerCase()}. Regularize para continuar.`
    );
  }

  return sub.plan;
}

export async function assertCanCreateTable(ctx: TenantContext) {
  const plan = await getActivePlan(ctx.companyId);
  const count = await prisma.restaurantTable.count({
    where: { companyId: ctx.companyId, deletedAt: null },
  });
  if (count >= plan.maxTables) {
    throw new ForbiddenError(
      `Limite de ${plan.maxTables} mesas do plano ${plan.name} atingido.`
    );
  }
}

export async function assertCanCreateUser(ctx: TenantContext) {
  const plan = await getActivePlan(ctx.companyId);
  const count = await prisma.user.count({
    where: { companyId: ctx.companyId, deletedAt: null },
  });
  if (count >= plan.maxUsers) {
    throw new ForbiddenError(
      `Limite de ${plan.maxUsers} usuários do plano ${plan.name} atingido.`
    );
  }
}

export async function assertCanCreateProduct(ctx: TenantContext) {
  const plan = await getActivePlan(ctx.companyId);
  const count = await prisma.product.count({
    where: { companyId: ctx.companyId, deletedAt: null },
  });
  if (count >= plan.maxProducts) {
    throw new ForbiddenError(
      `Limite de ${plan.maxProducts} produtos do plano ${plan.name} atingido.`
    );
  }
}
