# Regressões conhecidas e blindadas — MedSpace

Registro dos bugs corrigidos e do teste que impede cada um de voltar. Ver skill `/regressao`.

## Blindados com teste

### Correcoes da revisao de seguranca (06/12/2026)
Testes em `__tests__/integration/seguranca/`. Todos FALHAM com o codigo antigo (provado numa copia
com os arquivos de `HEAD`: 26 dos 34 casos caem) e passam com a correcao.
- **XSS por `javascript:` em `externalLink`** (`validators/education.ts`, create e update): agora so
  `http`/`https` (`education-link.test.ts`). A pagina `educacao-medica/page.tsx` tambem so renderiza o
  href se comecar com http(s) (defesa em profundidade; **sem teste** da pagina, e componente de servidor).
- **Conta bloqueada escrevia pelas rotas /api**: `upload`, `images/[id]`, `images/cover`, `anuncios` e
  `anuncios/[id]` usam `requireWriteSession()` (`lib/auth/guards.ts`): 401 sem sessao, 403 se
  `blockedAt` ou usuario removido, aceita ADMIN nas rotas de imagem. `DELETE /api/anuncios/[id]` agora
  chama `cancelarPedidosPendentes` antes do delete (`rotas-bloqueio.test.ts`).
- **Reset de senha por Host header** (`recuperar-senha/actions.ts`): link usa so `NEXT_PUBLIC_APP_URL`,
  com fallback constante `https://medspacebrasil.com.br`; nunca headers (`email-e-reset.test.ts`).
- **Seed com senha padrao**: `prisma/seed-guard.ts` recusa `NODE_ENV`/`VERCEL_ENV` = production
  (`seed-guard.test.ts`).
- **E-mail com caixa diferente**: cadastro grava em minusculas e checa duplicidade, login e reset buscam
  com `mode: "insensitive"` (cobre contas antigas gravadas com maiuscula, sem migration)
  (`email-e-reset.test.ts`, `login-email.test.ts`).
- `createMockPrisma` agora devolve `{ blockedAt: null }` em `user.findUnique` por padrao.

### Galeria do anúncio mostrava só 5 fotos e não ampliava (20/10/2026)
- **Sintoma (relato da Cejana):** anunciante envia até 10 fotos, mas só algumas
  aparecem; e não havia como ver a foto em tamanho maior.
- **Causa:** a página de detalhe (`src/app/(public)/anuncios/[slug]/page.tsx` e
  `aparelhos/[slug]/page.tsx`) renderizava `listing.images.slice(1, 5)` — capa + 4
  miniaturas, no máximo 5 — e as miniaturas eram `<div>` sem clique. Os dados do
  banco já vinham completos (o `include` não tem `take`).
- **Correção:** componente `src/components/anuncios/ListingGallery.tsx` (client) que
  renderiza uma miniatura para TODA imagem e abre um lightbox em tela cheia
  (object-contain, setas, teclado, miniaturas).
- **Teste:** `__tests__/unit/components/ListingGallery.test.tsx` — garante que N fotos
  geram N miniaturas (com o bug do slice seriam 5) e que o clique abre a visualização
  ampliada. Provado que falha com o código antigo reintroduzido numa cópia.
- **Commit:** fix(anuncios): galeria mostra todas as fotos e abre em tamanho maior.
- **17/11/2026:** a galeria ganhou lupa (pedido da Cejana). Os testes acima continuam
  valendo; o mesmo arquivo de teste cobre agora mouse, teclado, botões, toque, alta
  resolução e foco, e a matemática do zoom está em `__tests__/unit/lib/gallery-zoom.test.ts`.

### upload-security.test.ts travava no request.formData() (02/11/2026)
- **Sintoma:** 4 casos de `__tests__/integration/api/upload-security.test.ts` davam
  timeout (5s) ao chegar em `request.formData()`. Só o caso de 401 (que retorna antes
  do parse) passava.
- **Causa:** o parser multipart do `Request.formData()` (undici) trava sobre um `File`
  criado no ambiente jsdom deste runner. A rota (`src/app/api/upload/route.ts`) está
  correta; o problema era o round-trip de serializacao multipart no teste. Além disso,
  dois casos passariam "à toa" mesmo sem travar: o conteúdo era `"fake-image-data"`,
  que não tem magic bytes de imagem, então a rota rejeitava antes e as asserts dentro
  de `if (uploadCall)` nunca rodavam; e dois esperavam mensagem em inglês ("Invalid
  file type"/"File too large") enquanto a rota responde em português.
- **Correção (só no teste):** um stub `uploadRequest` entrega o `FormData` direto (sem
  passar pela serializacao multipart); bytes de cabeçalho reais (PNG/JPEG) fazem a
  validação por magic bytes passar e as asserts de nome de arquivo exercitarem de
  verdade; mensagens corrigidas para o português real; e um caso novo (arquivo que se
  diz imagem mas tem conteúdo falso deve dar 400) blinda a checagem de magic bytes.
- **Teste:** os 6 casos passam. Provado numa CÓPIA da rota no scratchpad: removendo a
  validação de magic bytes, o arquivo falso é aceito (201) e o caso novo FALHA; com a
  rota real, passa.
- **Nota de ambiente:** rodar a suíte inteira com workers paralelos pode derrubar
  processos por falta de memória quando a máquina está sob carga (swap cheio). Use
  `npx vitest run --no-file-parallelism` para um resultado estável; arquivos isolados
  rodam normal.
