import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

/**
 * Seed inicial:
 *   - 3 planos (Starter / Pro / Premium) com limites e preços em centavos
 *   - 1 usuário MASTER (proprietário da plataforma)
 *
 * Rode com:  npm run db:seed
 */

async function main() {
  // -------- Planos --------
  const plans = [
    {
      tier: "STARTER" as const,
      name: "Starter",
      priceCents: 4990, // R$ 49,90
      maxTables: 10,
      maxUsers: 5,
      maxProducts: 80,
      hasReports: true,
      hasStock: true,
      hasKitchenKds: false,
    },
    {
      tier: "PRO" as const,
      name: "Pro",
      priceCents: 9990, // R$ 99,90
      maxTables: 30,
      maxUsers: 15,
      maxProducts: 300,
      hasReports: true,
      hasStock: true,
      hasKitchenKds: true,
    },
    {
      tier: "PREMIUM" as const,
      name: "Premium",
      priceCents: 19990, // R$ 199,90
      maxTables: 200,
      maxUsers: 100,
      maxProducts: 5000,
      hasReports: true,
      hasStock: true,
      hasKitchenKds: true,
    },
  ];

  for (const p of plans) {
    await prisma.plan.upsert({
      where: { tier: p.tier },
      update: p,
      create: p,
    });
  }
  console.log(`✓ ${plans.length} planos criados/atualizados`);

  // -------- Master admin --------
  const masterEmail = (process.env.MASTER_EMAIL ?? "master@m7saas.com").toLowerCase();
  const masterPassword = process.env.MASTER_PASSWORD ?? "ChangeMe!123";

  const passwordHash = await bcrypt.hash(masterPassword, 12);

  await prisma.user.upsert({
    where: { email: masterEmail },
    update: { role: "MASTER", passwordHash, emailVerified: new Date() },
    create: {
      email: masterEmail,
      name: "Plataforma — Master",
      role: "MASTER",
      companyId: null,
      passwordHash,
      emailVerified: new Date(),
      isActive: true,
    },
  });
  console.log(`✓ Master admin: ${masterEmail}`);
  console.log("  (altere MASTER_PASSWORD no .env antes de produção)");
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
