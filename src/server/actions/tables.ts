"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole, scoped } from "@/server/tenant/context";
import { assertCanCreateTable } from "@/server/tenant/plan-limits";

/**
 * Módulo de Mesas — PADRÃO DE REFERÊNCIA para Server Actions de tenant.
 *
 * Todo módulo operacional (produtos, comandas, estoque, caixa...) segue
 * exatamente esta estrutura:
 *   1. "use server"
 *   2. requireRole([...])  -> sessão + papel + companyId (nunca do client)
 *   3. assert de limite de plano quando aplicável
 *   4. queries SEMPRE com scoped(ctx, ...) para forçar o companyId
 *   5. auditLog da ação
 *   6. revalidatePath
 *
 * Replique isto e você não tem como vazar dados entre tenants.
 */

const createTableSchema = z.object({
  number: z.coerce.number().int().positive(),
  label: z.string().optional(),
  seats: z.coerce.number().int().positive().optional(),
});

export async function listTables() {
  const ctx = await requireRole([
    "OWNER",
    "MANAGER",
    "WAITER",
    "CASHIER",
  ]);
  return prisma.restaurantTable.findMany({
    where: scoped(ctx),
    orderBy: { number: "asc" },
  });
}

export async function createTable(input: z.input<typeof createTableSchema>) {
  const ctx = await requireRole(["OWNER", "MANAGER"]);

  const parsed = createTableSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }

  // Controle automático de limite do plano
  await assertCanCreateTable(ctx);

  // Número de mesa único dentro da empresa?
  const dup = await prisma.restaurantTable.findFirst({
    where: scoped(ctx, { number: parsed.data.number }),
  });
  if (dup) {
    return {
      ok: false as const,
      error: `Já existe a mesa ${parsed.data.number}.`,
    };
  }

  const table = await prisma.restaurantTable.create({
    data: {
      companyId: ctx.companyId,
      number: parsed.data.number,
      label: parsed.data.label,
      seats: parsed.data.seats ?? 4,
    },
  });

  await prisma.auditLog.create({
    data: {
      companyId: ctx.companyId,
      userId: ctx.userId,
      action: "table.create",
      entity: "RestaurantTable",
      entityId: table.id,
    },
  });

  revalidatePath("/app/mesas");
  return { ok: true as const, table };
}

const updateStatusSchema = z.object({
  id: z.string().cuid(),
  status: z.enum(["FREE", "OCCUPIED", "AWAITING_BILL"]),
});

export async function setTableStatus(
  input: z.input<typeof updateStatusSchema>
) {
  const ctx = await requireRole(["OWNER", "MANAGER", "WAITER"]);

  const parsed = updateStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: "Dados inválidos" };
  }

  // scoped() garante que só atualiza mesa DA PRÓPRIA empresa
  const table = await prisma.restaurantTable.findFirst({
    where: scoped(ctx, { id: parsed.data.id }),
  });
  if (!table) {
    return { ok: false as const, error: "Mesa não encontrada." };
  }

  const updated = await prisma.restaurantTable.update({
    where: { id: table.id },
    data: { status: parsed.data.status },
  });

  revalidatePath("/app/mesas");
  return { ok: true as const, table: updated };
}

export async function softDeleteTable(id: string) {
  const ctx = await requireRole(["OWNER", "MANAGER"]);

  const table = await prisma.restaurantTable.findFirst({
    where: scoped(ctx, { id }),
  });
  if (!table) return { ok: false as const, error: "Mesa não encontrada." };

  await prisma.restaurantTable.update({
    where: { id: table.id },
    data: { deletedAt: new Date() },
  });

  await prisma.auditLog.create({
    data: {
      companyId: ctx.companyId,
      userId: ctx.userId,
      action: "table.delete",
      entity: "RestaurantTable",
      entityId: table.id,
    },
  });

  revalidatePath("/app/mesas");
  return { ok: true as const };
}
