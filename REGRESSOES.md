# Regressões conhecidas e blindadas — MedSpace

Registro dos bugs corrigidos e do teste que impede cada um de voltar. Ver skill `/regressao`.

Suite inteira num comando: `./testar.sh` (tsc + vitest sem paralelismo; 355 testes em 08/12/2026).

## Blindados com teste

### Copias que tinham sobrado (levantamento de 08/12/2026)
- **Excluir aparelho/educacao deixava a cobranca pagavel no Asaas**: a correcao de 06/12 pos
  `cancelarPedidosPendentes` antes do delete em `deleteListing` e no `DELETE /api/anuncios/[id]`,
  mas `deleteEquipment` e `deleteEducation` (que tambem passam pela cobranca) ficaram sem. Teste
  `__tests__/integration/seguranca/excluir-cancela-pedidos.test.ts` (as 3 actions). Falhou com o
  codigo de antes (2 de 6) e, numa copia de `deleteListing` sem a linha, pega a sala tambem.
- **IDs de taxonomia obsoletos/duplicados nas rotas /api/anuncios** (copia do bug de 29/07,
  `cd1f5a1`): POST e PUT gravavam os IDs crus (P2002/P2003 viravam 500). Agora usam
  `validSpecialtyIds`/`validEquipmentIds` como o painel e o admin.
- **PUT parcial em /api/anuncios/[id] apagava dados**: `updateListingSchema` (`.partial()`) ainda
  injeta os defaults (`specialtyIds: []`, `equipmentIds: []`, `state: ""`, `allSpecialties` e
  `requiresRqe` false); um PUT so com o titulo apagava especialidades, equipamentos e estado. A rota
  grava so as chaves que vieram no corpo. Hoje nenhuma tela usa essa rota (so chamada direta).
  Teste das duas: `__tests__/integration/regressao/api-anuncios-taxonomia.test.ts` (3 de 3 falhavam).

### Bugs antigos que nao tinham teste (blindados em 08/12/2026)
Cada teste foi rodado contra uma copia do codigo de antes da correcao (no scratchpad) e falhou.
- **Travessao em texto visivel** (pedido da cliente em 11/08 e 01/09, `96a32f5`) e **Google Ads na
  conta certa** AW-18151653017 (`d887754`): `__tests__/unit/texto/regressao-texto.test.ts` le todo
  `src/` com o parser do TypeScript (texto de JSX e strings; comentario e console.* nao contam).
- **Auto-login depois do cadastro tratado como falha** (`04a0a6d`) e **formulario volta preenchido
  sem a senha** (`850b9e7`): `__tests__/integration/regressao/cadastro-e-formularios.test.ts`.
- **Middleware decodificava o JWE e mandava logado para o login** (`997ff78`):
  `__tests__/integration/regressao/middleware.test.ts`.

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

## Sem teste ainda (levantamento de 08/12/2026)
Correcoes do `git log` que seguem sem teste proprio, com o motivo:
- `d6d8450` revalidateTag com perfil (Next 16): coberto pelo `tsc --noEmit` do `./testar.sh`.
- `90bd3e1` excluir foto apaga do storage, `9164b23` admin sobe foto e capa em qualquer anuncio:
  rotas de imagem so tem teste de bloqueio (`rotas-bloqueio.test.ts`); falta o caminho feliz.
- `98fb5d1` admin edita aparelho (era 404), `7537466` estado preservado ao editar anuncio,
  `5943148` cadastro contado uma vez no Analytics (WelcomeModal): pagina/componente, so E2E.
- `3e80f32`, `35664e8`, `dbe5c7f` (textos de planos, gratuidade, correcoes de junho) e as
  correcoes visuais de abril (logo, menu): texto e visual, sem teste automatico.
