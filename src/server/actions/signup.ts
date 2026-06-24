"use server";

import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { z } from "zod";

/**
 * Cadastro de empresa (fluxo SaaS).
 *
 * Cria atomicamente, numa transação:
 *   - Company (com slug único)
 *   - User OWNER (senha bcrypt, e-mail ainda não confirmado)
 *   - Subscription em TRIAL (vinculada ao plano STARTER por padrão)
 *   - VerificationToken para confirmação de e-mail
 *
 * O envio do e-mail de confirmação fica a cargo da camada de e-mail
 * (Resend/SMTP) — aqui retornamos o token para esse fluxo disparar.
 */

const signupSchema = z.object({
  companyName: z.string().min(2, "Nome da empresa muito curto"),
  ownerName: z.string().min(2, "Nome do responsável muito curto"),
  email: z.string().email("E-mail inválido"),
  password: z.string().min(8, "Senha deve ter ao menos 8 caracteres"),
  cnpj: z.string().optional(),
  phone: z.string().optional(),
});

export type SignupInput = z.infer<typeof signupSchema>;

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // remove acentos
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

async function uniqueSlug(base: string): Promise<string> {
  let slug = base || "empresa";
  let suffix = 0;
  // Loop até achar slug livre
  while (await prisma.company.findUnique({ where: { slug } })) {
    suffix += 1;
    slug = `${base}-${suffix}`;
  }
  return slug;
}

const TRIAL_DAYS = 14;

export async function signupCompany(input: SignupInput) {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }

  const data = parsed.data;
  const email = data.email.toLowerCase();

  // E-mail já existe?
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return { ok: false as const, error: "E-mail já cadastrado." };
  }

  // Plano padrão para o trial
  const starterPlan = await prisma.plan.findUnique({
    where: { tier: "STARTER" },
  });
  if (!starterPlan) {
    return {
      ok: false as const,
      error: "Planos não inicializados. Rode o seed.",
    };
  }

  const slug = await uniqueSlug(slugify(data.companyName));
  const passwordHash = await bcrypt.hash(data.password, 12);
  const verifyToken = randomBytes(32).toString("hex");
  const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const company = await tx.company.create({
        data: {
          name: data.companyName,
          slug,
          cnpj: data.cnpj,
          phone: data.phone,
          email,
        },
      });

      const owner = await tx.user.create({
        data: {
          name: data.ownerName,
          email,
          passwordHash,
          role: "OWNER",
          companyId: company.id,
        },
      });

      await tx.subscription.create({
        data: {
          companyId: company.id,
          planId: starterPlan.id,
          status: "TRIAL",
          trialEndsAt,
          currentPeriodEnd: trialEndsAt,
        },
      });

      await tx.verificationToken.create({
        data: {
          identifier: email,
          token: verifyToken,
          expires: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });

      await tx.auditLog.create({
        data: {
          companyId: company.id,
          userId: owner.id,
          action: "company.signup",
          entity: "Company",
          entityId: company.id,
        },
      });

      return { company, owner };
    });

    return {
      ok: true as const,
      companyId: result.company.id,
      slug: result.company.slug,
      // A camada de e-mail usa isto para montar o link de confirmação.
      verifyToken,
      email,
    };
  } catch {
    return {
      ok: false as const,
      error: "Falha ao criar empresa. Tente novamente.",
    };
  }
}
