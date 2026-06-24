# M7 SaaS — Plataforma para restaurantes, espetarias, bares e lanchonetes

Fundação **multi-tenant** de uma plataforma SaaS (multiempresa) construída com Next.js 15 (App Router), TypeScript, Prisma e PostgreSQL/Neon. Autenticação via Auth.js v5.

> **Estado desta entrega.** Este pacote contém a **base arquitetural deployável e validada**: schema completo do banco, camada de autenticação, isolamento de tenant por `companyId`, controle de limites de plano, middleware de rotas, seed (planos + master) e **dois módulos de referência** (cadastro de empresa e mesas) que estabelecem o padrão a ser replicado nos demais módulos. **Não é a aplicação inteira** — os módulos de UI restantes (cardápio, comandas, cozinha, estoque, caixa, relatórios, dashboards, integração Mercado Pago) seguem o mesmo padrão e podem ser construídos sobre esta base.

---

## Stack

| Camada        | Tecnologia                              |
| ------------- | --------------------------------------- |
| Frontend      | Next.js 15, TypeScript, Tailwind, Shadcn/UI |
| Backend       | App Router · Server Actions · Route Handlers |
| Banco         | PostgreSQL (Neon)                       |
| ORM           | Prisma 6                                |
| Auth          | Auth.js v5 (JWT em cookie httpOnly)     |
| Storage       | Vercel Blob                             |
| Cache / RL    | Vercel KV                               |
| Tempo real    | Pusher                                  |
| Pagamentos    | Mercado Pago                            |
| Hospedagem    | Vercel                                  |

---

## Arquitetura multi-tenant

Estratégia: **shared database, shared schema**, isolamento lógico por `companyId`.

- Toda tabela operacional carrega `companyId` + índice.
- O `MASTER` (dono da plataforma) tem `companyId = null` e opera o Dashboard Master.
- O isolamento é **forçado em um único ponto**: `src/server/tenant/context.ts`.
  - `requireTenant()` / `requireRole([...])` resolvem sessão → papel → `companyId`.
  - `scoped(ctx, where)` injeta `companyId` (e `deletedAt: null`) em toda query.
- **Regra de ouro:** nenhuma Server Action confia em `companyId` vindo do client. Sempre `ctx.companyId`.

Veja `src/server/actions/tables.ts` — é o **template** de qualquer módulo novo.

---

## Estrutura de pastas

```
prisma/
  schema.prisma          # 18 modelos, 12 enums, multi-tenant
  seed.ts                # planos + master admin
src/
  lib/
    prisma.ts            # client singleton
    auth.ts              # Auth.js v5 (credentials + tipos de sessão)
  middleware.ts          # gate de rotas (/app, /master, públicas)
  server/
    tenant/
      context.ts         # requireTenant / requireRole / scoped  ← núcleo
      plan-limits.ts     # limites automáticos por plano
    actions/
      signup.ts          # cadastro de empresa (company + owner + trial)
      tables.ts          # módulo de mesas (PADRÃO de referência)
  app/
    api/auth/[...nextauth]/route.ts
docs/
  DEPLOY.md              # guia passo a passo Neon + Vercel
.env.example
```

---

## Modelos do banco

Plataforma: `Plan`, `Company`, `Subscription`, `Payment`
Auth: `User`, `Account`, `Session`, `VerificationToken`
Operação: `RestaurantTable`, `Category`, `Product`, `Order`, `OrderItem`,
`StockItem`, `StockMovement`, `CashSession`, `CashTransaction`, `AuditLog`

Convenções:

- **Dinheiro** sempre `Int` em **centavos** (`priceCents`, `amountCents`).
- **Quantidades** em `Decimal(14,3)`.
- **Soft-delete** via `deletedAt` em entidades sensíveis a histórico.
- **Snapshots** em `OrderItem` (nome/preço no momento do pedido).

---

## Setup local

```bash
# 1. Dependências
npm install

# 2. Variáveis de ambiente
cp .env.example .env
#   -> preencha DATABASE_URL e DIRECT_URL (Neon) e AUTH_SECRET

# 3. Cliente Prisma + schema no banco
npm run db:push          # ou: npm run db:migrate (cria migration)

# 4. Seed (3 planos + master admin)
npm run db:seed

# 5. Dev
npm run dev              # http://localhost:3000
```

Gere o `AUTH_SECRET`:

```bash
openssl rand -base64 32
```

---

## Perfis de acesso

`MASTER` (plataforma) · `OWNER` · `MANAGER` · `WAITER` · `KITCHEN` · `CASHIER`

- Gate grosso de rotas: `src/middleware.ts`.
- Autorização fina por ação: `requireRole([...])` dentro de cada Server Action.

---

## Próximos módulos (mesmo padrão)

Cada um é um arquivo em `src/server/actions/` + UI em `src/app/app/<modulo>/`:

1. **Produtos & Categorias** — CRUD + upload Blob.
2. **QR Code por mesa** — gera PNG/PDF a partir de `table.qrToken` + `NEXT_PUBLIC_APP_URL`.
3. **Cardápio público** — rota `/menu/[slug]/[mesa]` (pública, sem auth).
4. **Comandas** — abre por mesa, recalcula `totalCents`, status.
5. **Cozinha (KDS)** — trilha `OrderItemStatus` + Pusher.
6. **Estoque** — baixa automática (`StockMovement` type `OUT`) e estorno (`REVERSAL`).
7. **Caixa** — `CashSession` + `CashTransaction`, resultado diário.
8. **Relatórios / Dashboards** — agregações escopadas por `companyId`.
9. **Mercado Pago** — `Subscription.mpPreapprovalId`, webhook em `/api/webhooks/mp`.

Cada módulo: `requireRole` → validação Zod → `scoped()` → `auditLog` → `revalidatePath`.

---

## Deploy

Passo a passo completo em [`docs/DEPLOY.md`](docs/DEPLOY.md).
