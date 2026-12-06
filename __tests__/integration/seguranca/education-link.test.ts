import { describe, it, expect } from "vitest"
import { createEducationSchema, updateEducationSchema } from "@/lib/validators/education"

const base = {
  title: "Mentoria de gestão",
  educationType: "MENTORIA",
  description: "Mentoria para médicos que querem abrir consultório.",
  educationModality: "ONLINE",
  whatsapp: "11999998888",
}

describe("externalLink so aceita http/https", () => {
  for (const bad of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,x"]) {
    it(`create rejeita ${bad}`, () => {
      const r = createEducationSchema.safeParse({ ...base, externalLink: bad })
      expect(r.success).toBe(false)
    })
    it(`update rejeita ${bad}`, () => {
      expect(updateEducationSchema.safeParse({ externalLink: bad }).success).toBe(false)
    })
  }
  it("aceita https", () => {
    expect(updateEducationSchema.safeParse({ externalLink: "https://exemplo.com.br/curso" }).success).toBe(true)
    expect(createEducationSchema.safeParse({ ...base, externalLink: "https://exemplo.com.br" }).success).toBe(true)
  })
})
