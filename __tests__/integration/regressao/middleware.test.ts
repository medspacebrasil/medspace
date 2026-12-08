// @vitest-environment node
import { describe, it, expect } from "vitest"
import { NextRequest } from "next/server"
import { middleware, config } from "@/middleware"

/**
 * Regressao 997ff78 (08/04): o middleware tentava decodificar o JWE da sessao
 * no Edge, falhava, e mandava todo mundo logado de volta para o login. Ele so
 * pode olhar a PRESENCA do cookie (o papel e conferido por auth() na pagina).
 */

const req = (url: string, cookie?: string) =>
  new NextRequest(new URL(url, "https://medspacebrasil.com.br"), {
    headers: cookie ? { cookie } : {},
  })

describe("middleware de sessao", () => {
  it("sem cookie, /painel vai para o login guardando o destino", () => {
    const res = middleware(req("/painel/anuncios?x=1"))
    const destino = new URL(res.headers.get("location")!)
    expect(destino.pathname).toBe("/login")
    expect(destino.searchParams.get("callbackUrl")).toBe("/painel/anuncios?x=1")
  })

  it("sem cookie, /admin e /api/admin tambem vao para o login", () => {
    expect(middleware(req("/admin")).headers.get("location")).toContain("/login")
    expect(middleware(req("/api/admin/clinicas")).headers.get("location")).toContain("/login")
  })

  it("com cookie de producao (__Secure-) segue, mesmo com valor opaco (JWE)", () => {
    const res = middleware(req("/painel", "__Secure-authjs.session-token=eyJhbGciOiJkaXIi.opaco"))
    expect(res.headers.get("location")).toBeNull()
  })

  it("com cookie de dev segue", () => {
    const res = middleware(req("/admin", "authjs.session-token=abc"))
    expect(res.headers.get("location")).toBeNull()
  })

  it("logado em /login ou /cadastro vai para o painel", () => {
    const c = "__Secure-authjs.session-token=abc"
    expect(new URL(middleware(req("/login", c)).headers.get("location")!).pathname).toBe("/painel")
    expect(new URL(middleware(req("/cadastro", c)).headers.get("location")!).pathname).toBe("/painel")
  })

  it("o matcher cobre as areas protegidas", () => {
    expect(config.matcher).toEqual(
      expect.arrayContaining(["/painel/:path*", "/admin/:path*", "/api/admin/:path*"])
    )
  })
})
