import { auth } from "@/lib/auth";
import type { UserRole } from "@prisma/client";

/**
 * Contexto autenticado e ESCOPADO POR TENANT.
 *
 * Toda Server Action / Route Handler que toca dados de uma empresa DEVE
 * obter o contexto por aqui. Isso garante, num único ponto, que:
 *   1. existe sessão válida;
 *   2. o usuário pertence a uma company (companyId != null);
 *   3. as queries Prisma sejam SEMPRE filtradas por esse companyId.
 *
 * Nunca confie em companyId vindo do client. Use SEMPRE o ctx.companyId.
 */

export class UnauthorizedError extends Error {
  constructor(message = "Não autenticado") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "Acesso negado") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export interface TenantContext {
  userId: string;
  companyId: string;
  role: UserRole;
}

export interface MasterContext {
  userId: string;
  role: "MASTER";
}

/**
 * Exige sessão de um usuário vinculado a uma empresa.
 * Retorna o contexto de tenant pronto para escopar queries.
 */
export async function requireTenant(): Promise<TenantContext> {
  const session = await auth();
  if (!session?.user?.id) throw new UnauthorizedError();

  const { id, role, companyId } = session.user;

  // MASTER opera a plataforma, não um tenant específico.
  if (role === "MASTER" || !companyId) {
    throw new ForbiddenError(
      "Esta ação exige um usuário vinculado a uma empresa."
    );
  }

  return { userId: id, companyId, role };
}

/**
 * Igual a requireTenant, mas valida que o papel está na lista permitida.
 * Ex: requireRole(["OWNER", "MANAGER"]) para ações administrativas.
 */
export async function requireRole(
  allowed: UserRole[]
): Promise<TenantContext> {
  const ctx = await requireTenant();
  if (!allowed.includes(ctx.role)) {
    throw new ForbiddenError(
      `Seu perfil (${ctx.role}) não tem permissão para esta ação.`
    );
  }
  return ctx;
}

/**
 * Exige o proprietário da PLATAFORMA (Dashboard Master).
 */
export async function requireMaster(): Promise<MasterContext> {
  const session = await auth();
  if (!session?.user?.id) throw new UnauthorizedError();
  if (session.user.role !== "MASTER") {
    throw new ForbiddenError("Área restrita ao administrador da plataforma.");
  }
  return { userId: session.user.id, role: "MASTER" };
}

/**
 * Helper de conveniência: injeta companyId num filtro Prisma.
 *
 * Uso:
 *   const where = scoped(ctx, { status: "OPEN" });
 *   prisma.order.findMany({ where });
 *
 * Resultado: { companyId: ctx.companyId, status: "OPEN", deletedAt: null }
 */
export function scoped<T extends Record<string, unknown>>(
  ctx: TenantContext,
  where: T = {} as T,
  opts: { includeSoftDeleted?: boolean } = {}
): T & { companyId: string; deletedAt?: null } {
  const base = { ...where, companyId: ctx.companyId } as T & {
    companyId: string;
    deletedAt?: null;
  };
  if (!opts.includeSoftDeleted) {
    base.deletedAt = null;
  }
  return base;
}
