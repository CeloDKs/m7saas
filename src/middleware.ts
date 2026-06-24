import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";

/**
 * Middleware de proteção de rotas.
 *
 * - Rotas públicas: landing, login, cadastro, recuperação, cardápio (/menu/*),
 *   webhooks e os endpoints internos do Auth.js.
 * - /master/*  -> exige role MASTER.
 * - /app/*      -> exige sessão de tenant (qualquer perfil de empresa).
 *
 * Observação: a autorização FINA (qual perfil pode qual ação) acontece nas
 * Server Actions via requireRole(). O middleware faz o gate grosso.
 */

const PUBLIC_PREFIXES = [
  "/",
  "/login",
  "/cadastro",
  "/recuperar-senha",
  "/redefinir-senha",
  "/confirmar-email",
  "/menu", // cardápio público via QR
  "/api/auth", // Auth.js
  "/api/webhooks", // Mercado Pago / Pusher auth
];

function isPublic(pathname: string): boolean {
  if (pathname === "/") return true;
  return PUBLIC_PREFIXES.some(
    (p) => p !== "/" && (pathname === p || pathname.startsWith(p + "/"))
  );
}

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const session = req.auth;

  if (isPublic(pathname)) return NextResponse.next();

  // Não logado em rota protegida -> login
  if (!session?.user) {
    const url = new URL("/login", req.nextUrl.origin);
    url.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(url);
  }

  const role = session.user.role;

  // Área master
  if (pathname.startsWith("/master")) {
    if (role !== "MASTER") {
      return NextResponse.redirect(new URL("/app", req.nextUrl.origin));
    }
    return NextResponse.next();
  }

  // Área de tenant: MASTER não tem company, manda pro painel dele
  if (pathname.startsWith("/app")) {
    if (role === "MASTER" || !session.user.companyId) {
      return NextResponse.redirect(new URL("/master", req.nextUrl.origin));
    }
    return NextResponse.next();
  }

  return NextResponse.next();
});

export const config = {
  // Ignora assets estáticos
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.png$|.*\\.svg$).*)"],
};
