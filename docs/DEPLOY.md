# Guia de Deploy — Neon + Vercel

Passo a passo para subir a base do M7 SaaS em produção.

---

## 1. Banco de dados (Neon)

1. Crie uma conta em **https://neon.tech** e um novo projeto PostgreSQL.
2. Em **Connection Details**, copie **duas** strings:
   - **Pooled** (com `-pooler` no host) → vira `DATABASE_URL`.
   - **Direct** (sem `-pooler`) → vira `DIRECT_URL` (usada nas migrations).
3. Garanta `?sslmode=require` no final de ambas.

> Por que duas? O Prisma faz migrations por conexão direta; a aplicação usa o
> pooler para suportar serverless (Vercel) sem estourar conexões.

---

## 2. Repositório

```bash
git init
git add .
git commit -m "feat: base multi-tenant M7 SaaS"
git remote add origin <seu-repo>
git push -u origin main
```

---

## 3. Projeto na Vercel

1. Em **https://vercel.com/new**, importe o repositório.
2. Framework: **Next.js** (detectado automaticamente).
3. Em **Environment Variables**, configure todas as chaves do `.env.example`:
   - `DATABASE_URL`, `DIRECT_URL`
   - `AUTH_SECRET`, `AUTH_URL`, `NEXTAUTH_URL` → use a URL do projeto Vercel (https)
   - `MASTER_EMAIL`, `MASTER_PASSWORD`
   - `MP_ACCESS_TOKEN`, `MP_PUBLIC_KEY`, `MP_WEBHOOK_SECRET`
   - `BLOB_READ_WRITE_TOKEN`
   - `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `KV_REST_API_READ_ONLY_TOKEN`
   - `PUSHER_APP_ID`, `PUSHER_SECRET`, `NEXT_PUBLIC_PUSHER_KEY`, `NEXT_PUBLIC_PUSHER_CLUSTER`
   - `NEXT_PUBLIC_APP_URL` → mesma URL pública

> **Storage e KV:** na aba **Storage** do projeto Vercel, crie um **Blob Store**
> e um **KV Database**. A Vercel injeta `BLOB_READ_WRITE_TOKEN` e as `KV_*`
> automaticamente — confirme que apareceram em Environment Variables.

---

## 4. Migrations em produção

O `build` já roda `prisma generate`. As migrations você aplica uma vez:

```bash
# localmente, apontando para o banco de produção (use a DIRECT_URL):
npx prisma migrate deploy
# OU, se ainda não criou migrations, para protótipo de schema:
npx prisma db push
```

Depois, rode o seed **uma vez** contra produção:

```bash
npm run db:seed
```

Isso cria os 3 planos e o usuário MASTER. **Troque `MASTER_PASSWORD` antes.**

---

## 5. Webhook do Mercado Pago

1. No painel do Mercado Pago → **Webhooks**, aponte para:
   `https://<seu-app>.vercel.app/api/webhooks/mp`
2. Eventos: `payment` e `subscription_preapproval`.
3. Copie o **secret** gerado para `MP_WEBHOOK_SECRET`.

(O handler do webhook faz parte do módulo de pagamentos, a ser construído sobre
os modelos `Subscription`/`Payment` já presentes no schema.)

---

## 6. Domínio próprio (opcional)

1. Vercel → **Settings → Domains** → adicione `app.seudominio.com`.
2. Configure o CNAME no seu DNS conforme instruções da Vercel.
3. Atualize `AUTH_URL`, `NEXTAUTH_URL` e `NEXT_PUBLIC_APP_URL` para o domínio.

---

## 7. Checklist final

- [ ] `DATABASE_URL` (pooled) e `DIRECT_URL` (direct) corretos
- [ ] `AUTH_SECRET` forte gerado com `openssl rand -base64 32`
- [ ] `AUTH_URL` / `NEXTAUTH_URL` apontando para a URL pública (https)
- [ ] Blob Store e KV criados e variáveis injetadas
- [ ] `prisma migrate deploy` (ou `db push`) executado
- [ ] `npm run db:seed` executado com `MASTER_PASSWORD` trocado
- [ ] Webhook do Mercado Pago configurado
- [ ] Login do MASTER funcionando em `/login`

---

## Notas de manutenção

- **Conexões serverless:** se ver erros de "too many connections", confirme que a
  aplicação usa a string **pooled**. Migrations sempre a **direct**.
- **Pusher cluster:** `sa1` (São Paulo) reduz latência no Brasil.
- **Rate limiting:** implemente sobre Vercel KV nas Route Handlers sensíveis
  (login, webhooks) — a infra de KV já está provisionada.
