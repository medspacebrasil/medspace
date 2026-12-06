/**
 * O seed cria contas com senha padrão conhecida (admin e clínica demo).
 * Nunca pode rodar em produção.
 */
export function assertSeedAllowed(env: Record<string, string | undefined> = process.env) {
  if (env.NODE_ENV === "production" || env.VERCEL_ENV === "production") {
    throw new Error(
      "Seed recusado em produção: cria contas com senha padrão (admin@medspace.com.br, clinica@demo.com)."
    )
  }
}
