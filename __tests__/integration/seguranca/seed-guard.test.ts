import { describe, it, expect } from "vitest"
import { assertSeedAllowed } from "../../../prisma/seed-guard"

describe("seed", () => {
  it("recusa rodar em producao", () => {
    expect(() => assertSeedAllowed({ NODE_ENV: "production" })).toThrow(/produção/)
    expect(() => assertSeedAllowed({ VERCEL_ENV: "production" })).toThrow(/produção/)
  })
  it("roda em desenvolvimento", () => {
    expect(() => assertSeedAllowed({ NODE_ENV: "development" })).not.toThrow()
    expect(() => assertSeedAllowed({})).not.toThrow()
  })
})
