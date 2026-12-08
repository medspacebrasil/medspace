import { describe, it, expect } from "vitest"
import { readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"
import ts from "typescript"

/**
 * Regressoes de texto e configuracao que ja voltaram a pedido da cliente.
 *
 * 1. Travessao (— e –) em texto visivel: a Cejana pediu para tirar em 11/08 e
 *    de novo em 01/09 (commit 96a32f5). O teste le todo .ts/.tsx de src/ e
 *    olha so o que pode chegar na tela: texto de JSX e literais de string.
 *    Comentario nao conta, e console.* tambem nao (vai para o log, nao para a
 *    pessoa).
 * 2. Google Ads na conta certa (d887754, 06/07): as conversoes foram recriadas
 *    na conta AW-18151653017. O ID antigo nao pode voltar, e o ID so pode
 *    morar em src/lib/analytics.ts (a fonte unica).
 */

// REGRESSAO_SRC so serve para provar o teste contra uma copia antiga do codigo.
const SRC = process.env.REGRESSAO_SRC ?? path.resolve(__dirname, "../../../src")

function arquivos(dir: string): string[] {
  const out: string[] = []
  for (const nome of readdirSync(dir)) {
    const p = path.join(dir, nome)
    if (statSync(p).isDirectory()) out.push(...arquivos(p))
    else if (/\.(ts|tsx)$/.test(nome) && !nome.endsWith(".d.ts")) out.push(p)
  }
  return out
}

function dentroDeConsole(node: ts.Node): boolean {
  for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
    if (ts.isCallExpression(n)) {
      const alvo = n.expression.getText()
      if (/^console\./.test(alvo)) return true
    }
  }
  return false
}

/** Textos que podem aparecer para o usuario, com a linha de cada um. */
export function textosVisiveis(arquivo: string, conteudo: string) {
  const sf = ts.createSourceFile(
    arquivo,
    conteudo,
    ts.ScriptTarget.Latest,
    true,
    arquivo.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  )
  const achados: { linha: number; texto: string }[] = []
  const visitar = (node: ts.Node) => {
    let texto: string | null = null
    if (ts.isJsxText(node)) texto = node.getText()
    else if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    )
      texto = node.text
    if (texto !== null && !dentroDeConsole(node)) {
      achados.push({ linha: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1, texto })
    }
    ts.forEachChild(node, visitar)
  }
  visitar(sf)
  return achados
}

describe("regressao de texto e configuracao", () => {
  const todos = arquivos(SRC)

  it("encontra os arquivos do site (sanidade)", () => {
    expect(todos.length).toBeGreaterThan(50)
  })

  it("nenhum texto visivel tem travessao (pedido da cliente em 11/08 e 01/09)", () => {
    const comTravessao: string[] = []
    for (const f of todos) {
      for (const { linha, texto } of textosVisiveis(f, readFileSync(f, "utf8"))) {
        if (/[—–]/.test(texto)) {
          comTravessao.push(`${path.relative(SRC, f)}:${linha}: ${texto.trim().slice(0, 80)}`)
        }
      }
    }
    expect(comTravessao).toEqual([])
  })

  it("o detector pega travessao em JSX e em string, e ignora comentario e console", () => {
    const exemplo = [
      "// comentario — pode",
      'console.warn("log — pode")',
      'const a = "string — nao pode"',
      "const b = <p>jsx – nao pode</p>",
    ].join("\n")
    const ruins = textosVisiveis("x.tsx", exemplo).filter((t) => /[—–]/.test(t.texto))
    expect(ruins.map((r) => r.linha)).toEqual([3, 4])
  })

  it("Google Ads aponta para a conta AW-18151653017 e so em lib/analytics.ts", () => {
    const comId: string[] = []
    for (const f of todos) {
      const c = readFileSync(f, "utf8")
      expect(c, path.relative(SRC, f)).not.toContain("AW-18129650685")
      if (/AW-\d{6,}/.test(c)) comId.push(path.relative(SRC, f))
    }
    expect(comId).toEqual([path.join("lib", "analytics.ts")])
    const analytics = readFileSync(path.join(SRC, "lib", "analytics.ts"), "utf8")
    expect(analytics).toContain('GOOGLE_ADS_ID = "AW-18151653017"')
  })
})
